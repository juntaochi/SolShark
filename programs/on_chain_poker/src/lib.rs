use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use solana_program::keccak;

declare_id!("K9CWF1m5J677Eu2DtJHpGL8yc8jvpoqwQXga53qH4hj");

#[program]
pub mod on_chain_poker {
    use super::*;

    pub fn initialize(
        ctx: Context<Initialize>,
        table_id: String,
        server_seed_hash: [u8; 32],
        rake_bps: u16,
    ) -> Result<()> {
        let game = &mut ctx.accounts.game;
        game.table_id = table_id;
        game.dealer = ctx.accounts.signer.key();
        game.mint = ctx.accounts.mint.key();
        game.pots = Vec::new();
        game.turn_index = 0;
        game.community_cards = Vec::new();
        game.players = [Player::default(); 6];
        game.server_seed_hash = server_seed_hash;
        game.revealed_seed = None;
        game.street = Street::Waiting;
        game.last_action_timestamp = Clock::get()?.unix_timestamp;
        game.deck_index = 0;
        game.rake_bps = rake_bps;
        game.betting_round = BettingRound::default();

        for i in 0..6 {
            game.client_seed_commitments[i] = None;
        }

        Ok(())
    }

    pub fn join_game(
        ctx: Context<JoinGame>,
        _name: String,
        buy_in: u64,
        session_key: Option<Pubkey>,
    ) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player = &ctx.accounts.player;

        require!(
            ctx.accounts.mint.key() == game.mint,
            PokerError::InvalidMint
        );

        for i in 0..6 {
            if game.players[i].authority == player.key() && game.players[i].status != 0 {
                return Err(PokerError::AlreadyJoined.into());
            }
        }

        let transfer_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.player_token_account.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: player.to_account_info(),
            },
        );
        token::transfer(transfer_ctx, buy_in)?;

        let mut joined = false;
        for i in 0..6 {
            if game.players[i].status == 0 {
                game.players[i].authority = player.key();
                game.players[i].chips = buy_in;
                game.players[i].status = 1;
                game.players[i].session_key = session_key;
                game.client_seed_commitments[i] = None;
                joined = true;
                break;
            }
        }

        require!(joined, PokerError::GameFull);
        Ok(())
    }

    pub fn commit_client_seed(ctx: Context<CommitClientSeed>, commitment: [u8; 32]) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_key = ctx.accounts.player.key();

        let mut stored = false;
        for i in 0..6 {
            if (game.players[i].authority == player_key
                || game.players[i].session_key == Some(player_key))
                && game.players[i].status != 0
            {
                require!(
                    game.client_seed_commitments[i].is_none(),
                    PokerError::ClientSeedAlreadyCommitted
                );
                game.client_seed_commitments[i] = Some(commitment);
                stored = true;
                break;
            }
        }

        require!(stored, PokerError::PlayerNotFound);
        Ok(())
    }

    pub fn reveal_seed(ctx: Context<RevealSeed>, server_seed: [u8; 32]) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let host = &ctx.accounts.host;

        let is_authorized_host = game.dealer == host.key()
            || game
                .players
                .iter()
                .any(|p| p.authority == game.dealer && p.session_key == Some(host.key()));
        require!(is_authorized_host, PokerError::NotHost);

        let computed_hash = keccak::hash(&server_seed).to_bytes();
        require!(
            computed_hash == game.server_seed_hash,
            PokerError::ServerSeedHashMismatch
        );

        game.revealed_seed = Some(server_seed);
        Ok(())
    }

    pub fn test_shuffle(ctx: Context<TestShuffle>, seed_bytes: [u8; 32]) -> Result<()> {
        let game = &mut ctx.accounts.game;
        game.shuffle(seed_bytes);
        Ok(())
    }

    pub fn place_bet(ctx: Context<PlaceBet>, amount: u64) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_pubkey = ctx.accounts.player.key();

        let mut max_current_bet = 0u64;
        for i in 0..6 {
            if game.players[i].status == 1 {
                max_current_bet = max_current_bet.max(game.players[i].current_bet);
            }
        }

        let mut player_found = false;
        for i in 0..6 {
            if (game.players[i].authority == player_pubkey
                || game.players[i].session_key == Some(player_pubkey))
                && game.players[i].status == 1
            {
                require!(
                    game.players[i].chips >= amount,
                    PokerError::InsufficientChips
                );

                let new_bet_total = game.players[i]
                    .current_bet
                    .checked_add(amount)
                    .ok_or(PokerError::Overflow)?;

                let raise_amount = new_bet_total.saturating_sub(max_current_bet);

                if raise_amount > 0 {
                    let min_raise = if game.betting_round.last_raise_amount > 0 {
                        game.betting_round.last_raise_amount
                    } else {
                        1
                    };

                    require!(raise_amount >= min_raise, PokerError::RaiseTooSmall);

                    game.betting_round.last_raise_amount = raise_amount;
                    game.betting_round.current_bet = new_bet_total;
                    game.betting_round.raise_count =
                        game.betting_round.raise_count.saturating_add(1);
                    game.reset_action_queue();
                } else {
                    require!(new_bet_total >= max_current_bet, PokerError::BetTooSmall);
                }

                game.players[i].chips = game.players[i]
                    .chips
                    .checked_sub(amount)
                    .ok_or(PokerError::InsufficientChips)?;

                game.players[i].current_bet = new_bet_total;

                player_found = true;
                break;
            }
        }

        require!(player_found, PokerError::PlayerNotFound);
        game.last_action_timestamp = Clock::get()?.unix_timestamp;
        Ok(())
    }

    pub fn fold(ctx: Context<Fold>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_pubkey = ctx.accounts.player.key();

        let mut player_found = false;
        for i in 0..6 {
            if (game.players[i].authority == player_pubkey
                || game.players[i].session_key == Some(player_pubkey))
                && game.players[i].status == 1
            {
                game.players[i].status = 2;
                player_found = true;
                break;
            }
        }

        require!(player_found, PokerError::PlayerNotFound);
        Ok(())
    }

    pub fn check_call(ctx: Context<CheckCall>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_pubkey = ctx.accounts.player.key();

        let mut max_bet = 0u64;
        for i in 0..6 {
            if game.players[i].status == 1 {
                max_bet = max_bet.max(game.players[i].current_bet);
            }
        }

        let mut player_found = false;
        for i in 0..6 {
            if (game.players[i].authority == player_pubkey
                || game.players[i].session_key == Some(player_pubkey))
                && game.players[i].status == 1
            {
                let call_amount = max_bet.saturating_sub(game.players[i].current_bet);

                if call_amount > 0 {
                    require!(
                        game.players[i].chips >= call_amount,
                        PokerError::InsufficientChips
                    );
                    game.players[i].chips -= call_amount;
                    game.players[i].current_bet += call_amount;
                }

                player_found = true;
                break;
            }
        }

        require!(player_found, PokerError::PlayerNotFound);
        Ok(())
    }

    pub fn next_turn(ctx: Context<NextTurn>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let signer_key = ctx.accounts.signer.key();

        let mut is_authorized = false;

        if game.dealer == signer_key {
            is_authorized = true;
        }
        if !is_authorized {
            for i in 0..6 {
                if game.players[i].authority == game.dealer
                    && game.players[i].session_key == Some(signer_key)
                {
                    is_authorized = true;
                    break;
                }
            }
        }
        if !is_authorized {
            let p = &game.players[game.turn_index as usize];
            if p.authority == signer_key || p.session_key == Some(signer_key) {
                is_authorized = true;
            }
        }

        require!(is_authorized, PokerError::Unauthorized);

        game.advance_turn();
        Ok(())
    }

    pub fn timeout_player(ctx: Context<TimeoutPlayer>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let current_time = Clock::get()?.unix_timestamp;

        require!(
            current_time
                .checked_sub(game.last_action_timestamp)
                .ok_or(PokerError::Overflow)?
                > 30,
            PokerError::NotTimedOut
        );

        let current_turn = game.turn_index as usize;
        if game.players[current_turn].status == 1 {
            game.players[current_turn].status = 2;
        }

        game.advance_turn();
        game.last_action_timestamp = current_time;

        Ok(())
    }

    pub fn start_game(ctx: Context<StartGame>, client_seeds: [[u8; 32]; 6]) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let host = &ctx.accounts.host;

        let is_authorized_host = game.dealer == host.key()
            || game
                .players
                .iter()
                .any(|p| p.authority == game.dealer && p.session_key == Some(host.key()));
        require!(is_authorized_host, PokerError::NotHost);

        require!(game.street == Street::Waiting, PokerError::GameInProgress);

        let server_seed = game.revealed_seed.ok_or(PokerError::SeedNotRevealed)?;

        let active_count = game.players.iter().filter(|p| p.status == 1).count();
        require!(active_count >= 2, PokerError::NotEnoughPlayers);

        for i in 0..6 {
            if game.players[i].status == 1 {
                let commitment =
                    game.client_seed_commitments[i].ok_or(PokerError::MissingClientCommitment)?;
                let provided_hash = keccak::hash(&client_seeds[i]).to_bytes();
                require!(commitment == provided_hash, PokerError::ClientSeedMismatch);
            }
        }

        let mut seed_material = Vec::with_capacity(32 * 8);
        seed_material.extend_from_slice(&server_seed);
        for seed in client_seeds.iter() {
            seed_material.extend_from_slice(seed);
        }
        seed_material.extend_from_slice(game.key().as_ref());
        let final_seed = keccak::hash(&seed_material).to_bytes();

        game.shuffle(final_seed);
        game.deck_index = 0;

        for i in 0..6 {
            if game.players[i].status == 1 {
                let card1 = game.deck[game.deck_index as usize];
                game.deck_index += 1;
                let card2 = game.deck[game.deck_index as usize];
                game.deck_index += 1;

                let salt_material = [
                    game.key().as_ref(),
                    &[i as u8],
                    &[game.deck_index],
                    &final_seed[..8],
                ]
                .concat();
                let salt = keccak::hash(&salt_material).to_bytes();

                let commit_material = [&[card1, card2][..], &salt[0..8]].concat();
                game.players[i].hand_commitment = Some(keccak::hash(&commit_material).to_bytes());
                game.players[i].revealed_hand = [255, 255];

                emit!(PlayerCardsDealt {
                    game: game.key(),
                    player: game.players[i].authority,
                    card1,
                    card2,
                    salt: salt[0..8].try_into().unwrap(),
                });
            } else {
                game.players[i].hand_commitment = None;
                game.players[i].revealed_hand = [255, 255];
            }
        }

        game.street = Street::PreFlop;
        game.last_action_timestamp = Clock::get()?.unix_timestamp;

        Ok(())
    }

    pub fn leave_game(ctx: Context<LeaveGame>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player = &ctx.accounts.player;

        let mut chips_to_return: u64 = 0;
        let mut player_found = false;
        require!(
            ctx.accounts.mint.key() == game.mint,
            PokerError::InvalidMint
        );

        for i in 0..6 {
            if game.players[i].authority == player.key() && game.players[i].status != 0 {
                chips_to_return = game.players[i].chips;

                game.players[i].status = 0;
                game.players[i].chips = 0;
                game.players[i].current_bet = 0;
                game.players[i].hand_commitment = None;
                game.players[i].revealed_hand = [255, 255];
                game.players[i].authority = Pubkey::default();
                game.client_seed_commitments[i] = None;

                player_found = true;
                break;
            }
        }

        require!(player_found, PokerError::PlayerNotFound);

        if game.dealer == player.key() {
            let mut new_host_found = false;
            for j in 0..6 {
                if game.players[j].status == 1 && game.players[j].authority != Pubkey::default() {
                    game.dealer = game.players[j].authority;
                    new_host_found = true;
                    break;
                }
            }
            if !new_host_found {
                for j in 0..6 {
                    if game.players[j].status == 3 && game.players[j].authority != Pubkey::default()
                    {
                        game.dealer = game.players[j].authority;
                        break;
                    }
                }
            }
        }

        if chips_to_return > 0 {
            let vault_bump = ctx.bumps.vault_authority;
            let game_key = game.key();
            let bump_array = [vault_bump];
            let signer_seeds: &[&[u8]] = &[b"vault", game_key.as_ref(), &bump_array];

            let signers = &[signer_seeds];
            let transfer_ctx = CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.player_token_account.to_account_info(),
                    authority: ctx.accounts.vault_authority.to_account_info(),
                },
                signers,
            );
            token::transfer(transfer_ctx, chips_to_return)?;
        }

        let active_count = game.players.iter().filter(|p| p.status != 0).count();
        if active_count <= 1 {
            game.street = Street::Waiting;
        }

        Ok(())
    }

    pub fn sit_out(ctx: Context<SitOut>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_pubkey = ctx.accounts.player.key();
        let current_time = Clock::get()?.unix_timestamp;

        for i in 0..6 {
            if game.players[i].authority == player_pubkey
                || game.players[i].session_key == Some(player_pubkey)
            {
                let current_status = game.players[i].status;

                require!(
                    current_status == 1 || current_status == 2,
                    PokerError::InvalidPlayerStatus
                );

                game.players[i].status = 3;
                game.players[i].sit_out_timestamp = current_time;

                if game.street != Street::Waiting && game.turn_index == i as u8 {
                    game.advance_turn();
                }

                return Ok(());
            }
        }

        Err(PokerError::PlayerNotFound.into())
    }

    pub fn sit_in(ctx: Context<SitIn>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_pubkey = ctx.accounts.player.key();

        for i in 0..6 {
            if (game.players[i].authority == player_pubkey
                || game.players[i].session_key == Some(player_pubkey))
                && game.players[i].status == 3
            {
                game.players[i].status = 1;
                return Ok(());
            }
        }

        Err(PokerError::PlayerNotFound.into())
    }

    pub fn close_game(ctx: Context<CloseGame>) -> Result<()> {
        let game = &ctx.accounts.game;
        let host = &ctx.accounts.host;

        require!(game.dealer == host.key(), PokerError::NotHost);

        for i in 0..6 {
            if game.players[i].status != 0 && game.players[i].chips > 0 {
                return Err(PokerError::PlayersStillInGame.into());
            }
        }

        Ok(())
    }

    pub fn reveal_hand(
        ctx: Context<RevealHand>,
        card1: u8,
        card2: u8,
        salt: [u8; 8],
    ) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_key = ctx.accounts.player.key();

        require!(
            game.street == Street::Showdown,
            PokerError::NotShowdownPhase
        );

        for i in 0..6 {
            if (game.players[i].authority == player_key
                || game.players[i].session_key == Some(player_key))
                && game.players[i].status == 1
            {
                let commitment = game.players[i]
                    .hand_commitment
                    .ok_or(PokerError::NoHandToReveal)?;

                let reveal_material = [&[card1, card2][..], &salt[..]].concat();
                let computed_commitment = keccak::hash(&reveal_material).to_bytes();

                require!(
                    commitment == computed_commitment,
                    PokerError::HandRevealMismatch
                );

                game.players[i].revealed_hand = [card1, card2];
                return Ok(());
            }
        }

        Err(PokerError::PlayerNotFound.into())
    }

    pub fn force_leave(ctx: Context<ForceLeave>, player_index: u8) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let current_time = Clock::get()?.unix_timestamp;

        require!(player_index < 6, PokerError::InvalidPlayerIndex);

        let target_player = &game.players[player_index as usize];

        require!(target_player.status == 3, PokerError::PlayerNotSittingOut);

        let sit_out_duration = current_time - target_player.sit_out_timestamp;
        require!(sit_out_duration > 300, PokerError::SitOutNotExpired);

        let chips_to_return = game.players[player_index as usize].chips;
        let target_authority = game.players[player_index as usize].authority;

        require!(
            ctx.accounts.target_player_token_account.owner == target_authority,
            PokerError::InvalidTokenOwner
        );
        require!(
            ctx.accounts.target_player_token_account.mint == game.mint,
            PokerError::InvalidMint
        );

        game.players[player_index as usize].status = 0;
        game.players[player_index as usize].chips = 0;
        game.players[player_index as usize].current_bet = 0;
        game.players[player_index as usize].hand_commitment = None;
        game.players[player_index as usize].revealed_hand = [255, 255];
        game.players[player_index as usize].sit_out_timestamp = 0;
        game.players[player_index as usize].authority = Pubkey::default();
        game.client_seed_commitments[player_index as usize] = None;

        if game.dealer == target_authority {
            for j in 0..6 {
                if game.players[j].status == 1 && game.players[j].authority != Pubkey::default() {
                    game.dealer = game.players[j].authority;
                    break;
                }
            }
        }

        if chips_to_return > 0 {
            let vault_bump = ctx.bumps.vault_authority;
            let game_key = game.key();
            let bump_array = [vault_bump];
            let signer_seeds: &[&[u8]] = &[b"vault", game_key.as_ref(), &bump_array];

            let signers = &[signer_seeds];
            let transfer_ctx = CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.target_player_token_account.to_account_info(),
                    authority: ctx.accounts.vault_authority.to_account_info(),
                },
                signers,
            );
            token::transfer(transfer_ctx, chips_to_return)?;
        }

        let active_count = game.players.iter().filter(|p| p.status != 0).count();
        if active_count <= 1 {
            game.street = Street::Waiting;
        }

        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(table_id: String)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = signer,
        space = Game::MAX_SIZE,
        seeds = [b"game", table_id.as_bytes()],
        bump
    )]
    pub game: Box<Account<'info, Game>>,
    #[account(mut)]
    pub signer: Signer<'info>,
    pub mint: Account<'info, Mint>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct JoinGame<'info> {
    #[account(
        mut,
        seeds = [b"game", game.table_id.as_bytes()],
        bump
    )]
    pub game: Box<Account<'info, Game>>,
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(
        mut,
        constraint = player_token_account.owner == player.key(),
        constraint = player_token_account.mint == mint.key()
    )]
    pub player_token_account: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = player,
        seeds = [b"vault", game.key().as_ref(), mint.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = vault_authority,
    )]
    pub vault: Account<'info, TokenAccount>,
    /// CHECK: PDA authority for the vault
    #[account(
        seeds = [b"vault", game.key().as_ref()],
        bump
    )]
    pub vault_authority: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CommitClientSeed<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
    #[account(mut)]
    pub player: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RevealSeed<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
    #[account(mut)]
    pub host: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct TestShuffle<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
}

#[derive(Accounts)]
pub struct PlaceBet<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
    pub player: Signer<'info>,
}

#[derive(Accounts)]
pub struct Fold<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
    pub player: Signer<'info>,
}

#[derive(Accounts)]
pub struct CheckCall<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
    pub player: Signer<'info>,
}

#[derive(Accounts)]
pub struct NextTurn<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
    pub signer: Signer<'info>,
}

#[derive(Accounts)]
pub struct TimeoutPlayer<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
}

#[derive(Accounts)]
pub struct StartGame<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
    pub host: Signer<'info>,
}

#[derive(Accounts)]
pub struct LeaveGame<'info> {
    #[account(
        mut,
        seeds = [b"game", game.table_id.as_bytes()],
        bump
    )]
    pub game: Box<Account<'info, Game>>,
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(constraint = mint.key() == game.mint)]
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        constraint = player_token_account.owner == player.key(),
        constraint = player_token_account.mint == mint.key()
    )]
    pub player_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        seeds = [b"vault", game.key().as_ref(), mint.key().as_ref()],
        bump,
        constraint = vault.owner == vault_authority.key(),
        constraint = vault.mint == mint.key()
    )]
    pub vault: Account<'info, TokenAccount>,
    /// CHECK: PDA authority for the vault
    #[account(
        seeds = [b"vault", game.key().as_ref()],
        bump
    )]
    pub vault_authority: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ForceLeave<'info> {
    #[account(
        mut,
        seeds = [b"game", game.table_id.as_bytes()],
        bump
    )]
    pub game: Box<Account<'info, Game>>,
    /// Caller can be anyone - no signer constraint needed for the target player
    pub caller: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        constraint = target_player_token_account.mint == mint.key()
    )]
    pub target_player_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        seeds = [b"vault", game.key().as_ref(), mint.key().as_ref()],
        bump,
        constraint = vault.owner == vault_authority.key(),
        constraint = vault.mint == mint.key()
    )]
    pub vault: Account<'info, TokenAccount>,
    /// CHECK: PDA authority for the vault
    #[account(
        seeds = [b"vault", game.key().as_ref()],
        bump
    )]
    pub vault_authority: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SitOut<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
    pub player: Signer<'info>,
}

#[derive(Accounts)]
pub struct SitIn<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
    pub player: Signer<'info>,
}

#[derive(Accounts)]
pub struct RevealHand<'info> {
    #[account(mut)]
    pub game: Box<Account<'info, Game>>,
    pub player: Signer<'info>,
}

#[derive(Accounts)]
pub struct CloseGame<'info> {
    #[account(
        mut,
        close = host,
        seeds = [b"game", game.table_id.as_bytes()],
        bump
    )]
    pub game: Box<Account<'info, Game>>,
    #[account(mut)]
    pub host: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum Street {
    Waiting,
    PreFlop,
    Flop,
    Turn,
    River,
    Showdown,
}

impl Default for Street {
    fn default() -> Self {
        Street::Waiting
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default)]
pub struct BettingRound {
    pub min_raise: u64,
    pub last_raise_amount: u64,
    pub current_bet: u64,
    pub raise_count: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct Pot {
    pub amount: u64,
    pub eligible_players: Vec<u8>,
}

#[account]
pub struct Game {
    pub table_id: String,
    pub dealer: Pubkey,
    pub pots: Vec<Pot>,
    pub turn_index: u8,
    pub community_cards: Vec<u8>,
    pub deck: [u8; 52],
    pub players: [Player; 6],
    pub server_seed_hash: [u8; 32],
    pub revealed_seed: Option<[u8; 32]>,
    pub client_seed_commitments: [Option<[u8; 32]>; 6],
    pub street: Street, // Current betting street
    pub last_action_timestamp: i64,
    pub deck_index: u8, // Next card position to deal from
    pub mint: Pubkey,   // SPL token mint for this table
    pub rake_bps: u16,  // Rake in basis points (0-10_000)
    pub betting_round: BettingRound,
}

impl Game {
    pub const MAX_SIZE: usize = (4 + 16)
        + 32
        + 8
        + 1
        + (4 + 5)
        + 52
        + (6 * Player::SIZE)
        + 32
        + 33
        + (6 * 33)
        + 1
        + 8
        + 1
        + 32
        + 2
        + (8 + 8 + 8 + 1)
        + 100; // Added buffer for safety

    pub fn shuffle(&mut self, seed_bytes: [u8; 32]) {
        if self.deck[0] == 0 && self.deck[1] == 0 {
            for i in 0..52 {
                self.deck[i] = i as u8;
            }
        }

        let mut seed = u64::from_le_bytes(seed_bytes[0..8].try_into().unwrap());
        let a: u64 = 6364136223846793005;
        let c: u64 = 1442695040888963407;

        for i in (1..52).rev() {
            seed = seed.wrapping_mul(a).wrapping_add(c);
            let j = (seed % ((i + 1) as u64)) as usize;
            let temp = self.deck[i];
            self.deck[i] = self.deck[j];
            self.deck[j] = temp;
        }
    }

    pub fn advance_turn(&mut self) {
        self.turn_index = (self.turn_index + 1) % 6;
        let mut skipped = 0;
        while self.players[self.turn_index as usize].status != 1 && skipped < 6 {
            self.turn_index = (self.turn_index + 1) % 6;
            skipped += 1;
        }
    }

    pub fn reset_action_queue(&mut self) {
        self.turn_index = 0;
        let mut skipped = 0;
        while self.players[self.turn_index as usize].status != 1 && skipped < 6 {
            self.turn_index = (self.turn_index + 1) % 6;
            skipped += 1;
        }
    }

    pub fn collect_bets_into_pots(&mut self) {
        let mut temp_pots: Vec<Pot> = Vec::new();
        let mut remaining_bets: [(u8, u64); 6] = [(0, 0); 6];

        for i in 0..6 {
            if self.players[i].status != 0 && self.players[i].current_bet > 0 {
                remaining_bets[i] = (i as u8, self.players[i].current_bet);
            }
        }

        while remaining_bets.iter().any(|(_, bet)| *bet > 0) {
            let min_bet = remaining_bets
                .iter()
                .filter(|(_, bet)| *bet > 0)
                .map(|(_, bet)| *bet)
                .min()
                .unwrap_or(0);

            if min_bet == 0 {
                break;
            }

            let mut pot_amount = 0u64;
            let mut eligible: Vec<u8> = Vec::new();

            for i in 0..6 {
                if remaining_bets[i].1 > 0 {
                    pot_amount += min_bet;
                    remaining_bets[i].1 -= min_bet;
                    eligible.push(i as u8);
                }
            }

            if pot_amount > 0 {
                temp_pots.push(Pot {
                    amount: pot_amount,
                    eligible_players: eligible,
                });
            }
        }

        for i in 0..6 {
            self.players[i].current_bet = 0;
        }

        self.pots.extend(temp_pots);
    }

    pub fn award_pots(&mut self) -> Vec<(u8, u64)> {
        let mut awards: Vec<(u8, u64)> = Vec::new();

        for pot in self.pots.iter() {
            if pot.eligible_players.is_empty() {
                continue;
            }

            let mut best_rank = u32::MAX;
            let mut winners: Vec<u8> = Vec::new();

            for &player_idx in pot.eligible_players.iter() {
                let player = &self.players[player_idx as usize];

                if player.status != 1 || player.revealed_hand == [255, 255] {
                    continue;
                }

                let rank = evaluate_hand(player.revealed_hand, &self.community_cards);

                if rank < best_rank {
                    best_rank = rank;
                    winners.clear();
                    winners.push(player_idx);
                } else if rank == best_rank {
                    winners.push(player_idx);
                }
            }

            if !winners.is_empty() {
                let share = pot.amount / winners.len() as u64;
                let remainder = pot.amount % winners.len() as u64;

                for (i, &winner_idx) in winners.iter().enumerate() {
                    let award = if i == 0 { share + remainder } else { share };
                    self.players[winner_idx as usize].chips += award;
                    awards.push((winner_idx, award));
                }
            }
        }

        self.pots.clear();
        awards
    }
}

fn evaluate_hand(hole_cards: [u8; 2], community: &Vec<u8>) -> u32 {
    if community.len() < 5 {
        return u32::MAX;
    }

    let mut all_cards = Vec::with_capacity(7);
    all_cards.push(hole_cards[0]);
    all_cards.push(hole_cards[1]);
    all_cards.extend_from_slice(&community[..5.min(community.len())]);

    let mut best_rank = u32::MAX;

    for combo in combinations_7_choose_5(&all_cards) {
        let rank = evaluate_5_card_hand(&combo);
        if rank < best_rank {
            best_rank = rank;
        }
    }

    best_rank
}

fn combinations_7_choose_5(cards: &[u8]) -> Vec<[u8; 5]> {
    let mut result = Vec::new();

    for i in 0..cards.len() {
        for j in (i + 1)..cards.len() {
            for k in (j + 1)..cards.len() {
                for l in (k + 1)..cards.len() {
                    for m in (l + 1)..cards.len() {
                        result.push([cards[i], cards[j], cards[k], cards[l], cards[m]]);
                    }
                }
            }
        }
    }

    result
}

fn evaluate_5_card_hand(cards: &[u8; 5]) -> u32 {
    let mut ranks = [0u8; 5];
    let mut suits = [0u8; 5];

    for i in 0..5 {
        ranks[i] = cards[i] % 13;
        suits[i] = cards[i] / 13;
    }

    ranks.sort_unstable();

    let is_flush = suits[0] == suits[1]
        && suits[1] == suits[2]
        && suits[2] == suits[3]
        && suits[3] == suits[4];

    let is_straight = if ranks == [0, 1, 2, 3, 12] {
        true
    } else {
        ranks[4] - ranks[0] == 4
            && ranks[1] - ranks[0] == 1
            && ranks[2] - ranks[0] == 2
            && ranks[3] - ranks[0] == 3
    };

    let mut rank_counts = [0u8; 13];
    for &rank in ranks.iter() {
        rank_counts[rank as usize] += 1;
    }

    let mut counts = [0u8; 5];
    for &count in rank_counts.iter() {
        if count > 0 {
            counts[count as usize] += 1;
        }
    }

    let hand_type = if is_straight && is_flush {
        8
    } else if counts[4] == 1 {
        7
    } else if counts[3] == 1 && counts[2] == 1 {
        6
    } else if is_flush {
        5
    } else if is_straight {
        4
    } else if counts[3] == 1 {
        3
    } else if counts[2] == 2 {
        2
    } else if counts[2] == 1 {
        1
    } else {
        0
    };

    let high_card = ranks[4] as u32;

    (8 - hand_type) * 1000 + (12 - high_card)
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default)]
pub struct Player {
    pub authority: Pubkey,
    pub chips: u64,
    pub status: u8, // 0=Empty, 1=Active, 2=Folded, 3=SittingOut
    pub current_bet: u64,
    pub hand_commitment: Option<[u8; 32]>,
    pub revealed_hand: [u8; 2],
    pub sit_out_timestamp: i64,
    pub session_key: Option<Pubkey>,
}

impl Player {
    pub const SIZE: usize = 32 + 8 + 1 + 8 + 33 + 2 + 8 + 33;
}

#[error_code]
pub enum PokerError {
    #[msg("Game is already in progress")]
    GameInProgress,
    #[msg("Game is full")]
    GameFull,
    #[msg("Insufficient chips for bet")]
    InsufficientChips,
    #[msg("Player not found in game")]
    PlayerNotFound,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("Player has not timed out yet")]
    NotTimedOut,
    #[msg("Buy-in amount is out of the allowed range")]
    BuyInOutOfRange,
    #[msg("Player has already joined this game")]
    AlreadyJoined,
    #[msg("Only the host can perform this action")]
    NotHost,
    #[msg("Need at least 2 players to start")]
    NotEnoughPlayers,
    #[msg("Game has not started yet")]
    GameNotStarted,
    #[msg("Invalid mint for this game")]
    InvalidMint,
    #[msg("Unauthorized action")]
    Unauthorized,
    #[msg("Rake bps must be <= 10_000")]
    InvalidRakeBps,
    #[msg("Required PDA bump missing")]
    BumpNotFound,
    #[msg("Server seed has not been revealed")]
    SeedNotRevealed,
    #[msg("Provided server seed does not match commitment")]
    ServerSeedHashMismatch,
    #[msg("Missing client seed commitment")]
    MissingClientCommitment,
    #[msg("Client seed does not match commitment")]
    ClientSeedMismatch,
    #[msg("Client seed already committed")]
    ClientSeedAlreadyCommitted,
    #[msg("Cannot close game with players still in game or chips in pot")]
    PlayersStillInGame,
    #[msg("Not in showdown phase")]
    NotShowdownPhase,
    #[msg("No hand to reveal")]
    NoHandToReveal,
    #[msg("Hand reveal does not match commitment")]
    HandRevealMismatch,
    #[msg("Invalid player index")]
    InvalidPlayerIndex,
    #[msg("Player is not sitting out")]
    PlayerNotSittingOut,
    #[msg("Sit-out period has not expired (5 minutes required)")]
    SitOutNotExpired,
    #[msg("Token account owner does not match player")]
    InvalidTokenOwner,
    #[msg("Invalid player status for this action")]
    InvalidPlayerStatus,
    #[msg("Raise amount is too small (must match or exceed last raise)")]
    RaiseTooSmall,
    #[msg("Bet amount is too small")]
    BetTooSmall,
}

#[event]
pub struct PlayerCardsDealt {
    pub game: Pubkey,
    pub player: Pubkey,
    pub card1: u8,
    pub card2: u8,
    pub salt: [u8; 8],
}
