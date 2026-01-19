use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use solana_program::hash::hash;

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
        game.server_seed_hash = server_seed_hash;
        game.revealed_seed = None;
        game.client_seed_commitments = [None; 6];
        game.pot = 0;
        game.turn_index = 0;
        game.game_state = 0; // 0 = Waiting to Start
        game.last_action_timestamp = Clock::get()?.unix_timestamp;
        game.mint = ctx.accounts.mint.key();
        require!(rake_bps <= 10_000, PokerError::InvalidRakeBps);
        game.rake_bps = rake_bps;
        // Initialize players logic is handled by Default trait
        Ok(())
    }

    pub fn join_game(
        ctx: Context<JoinGame>,
        name: String,
        buy_in: u64,
        session_key: Option<Pubkey>,
    ) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player = &mut ctx.accounts.player;
        let _ = name;

        // Check if game is in "Waiting" state
        require!(game.game_state == 0, PokerError::GameInProgress);

        // Check buy-in is positive
        require!(buy_in > 0, PokerError::BuyInOutOfRange);
        require!(
            ctx.accounts.mint.key() == game.mint,
            PokerError::InvalidMint
        );

        // Check if player already joined (prevent duplicates)
        for i in 0..6 {
            if game.players[i].authority == player.key() && game.players[i].status != 0 {
                return Err(PokerError::AlreadyJoined.into());
            }
        }

        // Transfer SPL tokens from player to vault PDA
        let transfer_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.player_token_account.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: player.to_account_info(),
            },
        );
        token::transfer(transfer_ctx, buy_in)?;

        // Find empty slot and register player
        let mut joined = false;
        for i in 0..6 {
            if game.players[i].status == 0 {
                // 0 = Inactive
                game.players[i].authority = player.key();
                game.players[i].chips = buy_in;
                game.players[i].status = 1; // 1 = Active
                game.players[i].session_key = session_key;
                // game.players[i].name = name; // If we added name later
                game.client_seed_commitments[i] = None;
                joined = true;
                break;
            }
        }

        require!(joined, PokerError::GameFull);
        msg!(
            "Player joined: {} with Session Key: {:?}",
            player.key(),
            session_key
        );

        Ok(())
    }

    pub fn commit_client_seed(ctx: Context<CommitClientSeed>, commitment: [u8; 32]) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_key = ctx.accounts.player.key();

        require!(game.game_state == 0, PokerError::GameInProgress);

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

        // Only host or host's session key can reveal
        let is_authorized_host = game.dealer == host.key()
            || game
                .players
                .iter()
                .any(|p| p.authority == game.dealer && p.session_key == Some(host.key()));
        require!(is_authorized_host, PokerError::NotHost);

        let computed_hash = hash(&server_seed).to_bytes();
        require!(
            computed_hash == game.server_seed_hash,
            PokerError::ServerSeedHashMismatch
        );

        game.revealed_seed = Some(server_seed);
        Ok(())
    }

    // Temporary instruction for verification
    pub fn test_shuffle(ctx: Context<TestShuffle>, seed_bytes: [u8; 32]) -> Result<()> {
        let game = &mut ctx.accounts.game;
        game.shuffle(seed_bytes);
        msg!("Deck shuffled with seed: {:?}", seed_bytes);
        Ok(())
    }

    pub fn place_bet(ctx: Context<PlaceBet>, amount: u64) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_pubkey = ctx.accounts.player.key();

        // Find the player in the game
        let mut player_found = false;
        for i in 0..6 {
            if (game.players[i].authority == player_pubkey
                || game.players[i].session_key == Some(player_pubkey))
                && game.players[i].status == 1
            {
                // Check if player has enough chips
                require!(
                    game.players[i].chips >= amount,
                    PokerError::InsufficientChips
                );

                // Deduct chips from player
                game.players[i].chips = game.players[i]
                    .chips
                    .checked_sub(amount)
                    .ok_or(PokerError::InsufficientChips)?;

                // Add to current bet
                game.players[i].current_bet = game.players[i]
                    .current_bet
                    .checked_add(amount)
                    .ok_or(PokerError::Overflow)?;

                // Add to pot
                game.pot = game.pot.checked_add(amount).ok_or(PokerError::Overflow)?;

                player_found = true;
                msg!(
                    "Player index {} bet {} chips (Signer: {})",
                    i,
                    amount,
                    player_pubkey
                );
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
                game.players[i].status = 2; // 2 = Folded
                player_found = true;
                msg!("Player index {} folded (Signer: {})", i, player_pubkey);
                break;
            }
        }

        require!(player_found, PokerError::PlayerNotFound);
        Ok(())
    }

    pub fn check_call(ctx: Context<CheckCall>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_pubkey = ctx.accounts.player.key();

        // Find max bet among active players
        let mut max_bet = 0u64;
        for i in 0..6 {
            if game.players[i].status == 1 {
                max_bet = max_bet.max(game.players[i].current_bet);
            }
        }

        // Find player and match bet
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
                    game.pot += call_amount;
                    msg!(
                        "Player index {} called {} (Signer: {})",
                        i,
                        call_amount,
                        player_pubkey
                    );
                } else {
                    msg!("Player index {} checked (Signer: {})", i, player_pubkey);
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

        // Authorization check: either host or current player (wallet or session key)
        let mut is_authorized = false;

        // 1. Check if host (main wallet)
        if game.dealer == signer_key {
            is_authorized = true;
        }
        // 2. Check if host's session key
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
        // 3. Check if current player (wallet or session key)
        if !is_authorized {
            let p = &game.players[game.turn_index as usize];
            if p.authority == signer_key || p.session_key == Some(signer_key) {
                is_authorized = true;
            }
        }

        require!(is_authorized, PokerError::Unauthorized);

        game.advance_turn();
        msg!("Turn advanced to player index {}", game.turn_index);
        Ok(())
    }

    pub fn timeout_player(ctx: Context<TimeoutPlayer>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let current_time = Clock::get()?.unix_timestamp;

        // Timeout threshold: 30 seconds
        require!(
            current_time
                .checked_sub(game.last_action_timestamp)
                .ok_or(PokerError::Overflow)?
                > 30,
            PokerError::NotTimedOut
        );

        // Force current player to fold
        let current_turn = game.turn_index as usize;
        if game.players[current_turn].status == 1 {
            game.players[current_turn].status = 2; // 2 = Folded
            msg!(
                "Player {} timed out and folded",
                game.players[current_turn].authority
            );
        }

        // Advance turn
        game.advance_turn();
        game.last_action_timestamp = current_time;

        Ok(())
    }

    /// Host starts the game when 2+ players have joined
    pub fn start_game(ctx: Context<StartGame>, client_seeds: [[u8; 32]; 6]) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let host = &ctx.accounts.host;

        // Only host or host's session key can start
        let is_authorized_host = game.dealer == host.key()
            || game
                .players
                .iter()
                .any(|p| p.authority == game.dealer && p.session_key == Some(host.key()));
        require!(is_authorized_host, PokerError::NotHost);

        // Game must be in Waiting state
        require!(game.game_state == 0, PokerError::GameInProgress);

        let server_seed = game.revealed_seed.ok_or(PokerError::SeedNotRevealed)?;

        // Count active players
        let active_count = game.players.iter().filter(|p| p.status == 1).count();
        require!(active_count >= 2, PokerError::NotEnoughPlayers);

        // Verify commitments and combine seeds
        for i in 0..6 {
            if game.players[i].status == 1 {
                let commitment =
                    game.client_seed_commitments[i].ok_or(PokerError::MissingClientCommitment)?;
                let provided_hash = hash(&client_seeds[i]).to_bytes();
                require!(commitment == provided_hash, PokerError::ClientSeedMismatch);
            }
        }

        let mut seed_material = Vec::with_capacity(32 * 8);
        seed_material.extend_from_slice(&server_seed);
        for seed in client_seeds.iter() {
            seed_material.extend_from_slice(seed);
        }
        seed_material.extend_from_slice(game.key().as_ref());
        let final_seed = hash(&seed_material).to_bytes();

        // Shuffle the deck
        game.shuffle(final_seed);
        game.deck_index = 0;

        // Deal 2 cards to each active player (commitment-based for privacy)
        for i in 0..6 {
            if game.players[i].status == 1 {
                let card1 = game.deck[game.deck_index as usize];
                game.deck_index += 1;
                let card2 = game.deck[game.deck_index as usize];
                game.deck_index += 1;

                // Generate deterministic salt from game key + player index + deck position
                // This allows the player to reconstruct their salt for reveal
                let salt_material = [
                    game.key().as_ref(),
                    &[i as u8],
                    &[game.deck_index],
                    &final_seed[..8],
                ]
                .concat();
                let salt = hash(&salt_material).to_bytes();

                // Store commitment: hash(card1 || card2 || salt[0..8])
                let commit_material = [&[card1, card2][..], &salt[0..8]].concat();
                game.players[i].hand_commitment = Some(hash(&commit_material).to_bytes());
                game.players[i].revealed_hand = [255, 255]; // hidden until showdown

                emit!(PlayerCardsDealt {
                    game: game.key(),
                    player: game.players[i].authority,
                    card1,
                    card2,
                    salt: salt[0..8].try_into().unwrap(),
                });
            } else {
                // Mark empty hands
                game.players[i].hand_commitment = None;
                game.players[i].revealed_hand = [255, 255];
            }
        }

        // Transition to PreFlop
        game.game_state = 1;
        game.last_action_timestamp = Clock::get()?.unix_timestamp;

        msg!("Game started with {} players", active_count);
        Ok(())
    }

    /// Player leaves the game and cashes out remaining chips
    pub fn leave_game(ctx: Context<LeaveGame>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player = &ctx.accounts.player;

        // Find player and get their chips
        let mut chips_to_return: u64 = 0;
        let mut player_found = false;
        require!(
            ctx.accounts.mint.key() == game.mint,
            PokerError::InvalidMint
        );

        for i in 0..6 {
            if game.players[i].authority == player.key() && game.players[i].status != 0 {
                chips_to_return = game.players[i].chips;

                // Reset player slot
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

        // If leaving player is the host, transfer to next active player
        if game.dealer == player.key() {
            let mut new_host_found = false;
            for j in 0..6 {
                if game.players[j].status == 1 && game.players[j].authority != Pubkey::default() {
                    game.dealer = game.players[j].authority;
                    msg!("Host transferred to {}", game.dealer);
                    new_host_found = true;
                    break;
                }
            }
            // If no active players, try sitting out players
            if !new_host_found {
                for j in 0..6 {
                    if game.players[j].status == 3 && game.players[j].authority != Pubkey::default()
                    {
                        game.dealer = game.players[j].authority;
                        msg!("Host transferred to sitting out player {}", game.dealer);
                        break;
                    }
                }
            }
        }

        // Transfer SPL tokens back to player with rake (if applicable)
        if chips_to_return > 0 {
            // Set rake_bps to 0 when using rake-free mints such as SHARK
            let rake_bps: u64 = game.rake_bps.into();
            let rake_amount = chips_to_return
                .checked_mul(rake_bps)
                .ok_or(PokerError::Overflow)?
                / 10_000;
            let payout = chips_to_return
                .checked_sub(rake_amount)
                .ok_or(PokerError::Overflow)?;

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
            token::transfer(transfer_ctx, payout)?;
        }

        msg!(
            "Player {} left with {} tokens",
            player.key(),
            chips_to_return
        );
        Ok(())
    }

    /// Player sits out (temporarily away)
    pub fn sit_out(ctx: Context<SitOut>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_pubkey = ctx.accounts.player.key();
        let current_time = Clock::get()?.unix_timestamp;

        for i in 0..6 {
            if game.players[i].authority == player_pubkey
                || game.players[i].session_key == Some(player_pubkey)
            {
                let current_status = game.players[i].status;

                // Only Active (1) or Folded (2) players can sit out
                require!(
                    current_status == 1 || current_status == 2,
                    PokerError::InvalidPlayerStatus
                );

                // Change status to SittingOut
                game.players[i].status = 3;
                game.players[i].sit_out_timestamp = current_time;

                // If game is in progress and it was this player's turn, advance it
                if game.game_state != 0 && game.turn_index == i as u8 {
                    msg!("Player sat out during their turn. Advancing turn.");
                    game.advance_turn();
                }

                msg!("Player {} is now sitting out", player_pubkey);
                return Ok(());
            }
        }

        Err(PokerError::PlayerNotFound.into())
    }

    /// Player returns from sitting out
    pub fn sit_in(ctx: Context<SitIn>) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_pubkey = ctx.accounts.player.key();

        for i in 0..6 {
            if (game.players[i].authority == player_pubkey
                || game.players[i].session_key == Some(player_pubkey))
                && game.players[i].status == 3
            {
                game.players[i].status = 1; // 1 = Active
                msg!("Player index {} is back (Signer: {})", i, player_pubkey);
                return Ok(());
            }
        }

        Err(PokerError::PlayerNotFound.into())
    }

    /// Close the game account and reclaim rent (host only)
    /// Use this to clean up old/incompatible game accounts
    pub fn close_game(ctx: Context<CloseGame>) -> Result<()> {
        let game = &ctx.accounts.game;
        let host = &ctx.accounts.host;

        // Only host can close
        require!(game.dealer == host.key(), PokerError::NotHost);

        // Check no active players with chips (prevent rug)
        for i in 0..6 {
            if game.players[i].status != 0 && game.players[i].chips > 0 {
                return Err(PokerError::PlayersStillInGame.into());
            }
        }

        msg!("Game closed by host {}", host.key());
        Ok(())
    }

    /// Player reveals their hand during showdown
    /// Players must provide the original cards and salt that match their commitment
    pub fn reveal_hand(
        ctx: Context<RevealHand>,
        card1: u8,
        card2: u8,
        salt: [u8; 8],
    ) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let player_key = ctx.accounts.player.key();

        // Must be in showdown phase (game_state == 5)
        require!(game.game_state == 5, PokerError::NotShowdownPhase);

        // Find player and verify commitment
        for i in 0..6 {
            if (game.players[i].authority == player_key
                || game.players[i].session_key == Some(player_key))
                && game.players[i].status == 1
            {
                // Get stored commitment
                let commitment = game.players[i]
                    .hand_commitment
                    .ok_or(PokerError::NoHandToReveal)?;

                // Verify: hash(card1 || card2 || salt) == commitment
                let reveal_material = [&[card1, card2][..], &salt[..]].concat();
                let computed_commitment = hash(&reveal_material).to_bytes();

                require!(
                    commitment == computed_commitment,
                    PokerError::HandRevealMismatch
                );

                // Store revealed cards
                game.players[i].revealed_hand = [card1, card2];

                msg!("Player {} revealed hand: {} {}", player_key, card1, card2);
                return Ok(());
            }
        }

        Err(PokerError::PlayerNotFound.into())
    }

    /// Anyone can force a player to leave if they've been sitting out > 5 minutes
    /// The player's chips are transferred back to their token account
    pub fn force_leave(ctx: Context<ForceLeave>, player_index: u8) -> Result<()> {
        let game = &mut ctx.accounts.game;
        let current_time = Clock::get()?.unix_timestamp;

        require!(player_index < 6, PokerError::InvalidPlayerIndex);

        let target_player = &game.players[player_index as usize];

        // Must be sitting out (status == 3)
        require!(target_player.status == 3, PokerError::PlayerNotSittingOut);

        // Must have been sitting out for > 5 minutes (300 seconds)
        let sit_out_duration = current_time - target_player.sit_out_timestamp;
        require!(sit_out_duration > 300, PokerError::SitOutNotExpired);

        // Get chips to return
        let chips_to_return = game.players[player_index as usize].chips;
        let target_authority = game.players[player_index as usize].authority;

        // Verify token account belongs to the target player
        require!(
            ctx.accounts.target_player_token_account.owner == target_authority,
            PokerError::InvalidTokenOwner
        );
        require!(
            ctx.accounts.target_player_token_account.mint == game.mint,
            PokerError::InvalidMint
        );

        // Reset player slot
        game.players[player_index as usize].status = 0;
        game.players[player_index as usize].chips = 0;
        game.players[player_index as usize].current_bet = 0;
        game.players[player_index as usize].hand_commitment = None;
        game.players[player_index as usize].revealed_hand = [255, 255];
        game.players[player_index as usize].sit_out_timestamp = 0;
        game.players[player_index as usize].authority = Pubkey::default();
        game.client_seed_commitments[player_index as usize] = None;

        // Transfer host if needed
        if game.dealer == target_authority {
            for j in 0..6 {
                if game.players[j].status == 1 && game.players[j].authority != Pubkey::default() {
                    game.dealer = game.players[j].authority;
                    msg!("Host transferred to {}", game.dealer);
                    break;
                }
            }
        }

        // Transfer chips back to target player's token account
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

        msg!(
            "Player {} force-kicked after {} seconds sitting out",
            target_authority,
            sit_out_duration
        );
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(table_id: String)]
pub struct Initialize<'info> {
    #[account(
        init, 
        payer = signer, 
        space = 8 + Game::MAX_SIZE,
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
        bump,
        realloc = 8 + Game::MAX_SIZE,
        realloc::payer = player,
        realloc::zero = false,
    )]
    pub game: Box<Account<'info, Game>>,
    #[account(constraint = mint.key() == game.mint)]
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
        token::authority = vault_authority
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
    #[account(
        mut,
        realloc = 8 + Game::MAX_SIZE,
        realloc::payer = player,
        realloc::zero = false,
    )]
    pub game: Box<Account<'info, Game>>,
    #[account(mut)]
    pub player: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RevealSeed<'info> {
    #[account(
        mut,
        realloc = 8 + Game::MAX_SIZE,
        realloc::payer = host,
        realloc::zero = false,
    )]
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
    #[account(constraint = mint.key() == game.mint)]
    pub mint: Account<'info, Mint>,
    /// The target player's token account to receive their chips
    #[account(mut)]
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

#[derive(Accounts)]
pub struct RevealHand<'info> {
    #[account(
        mut,
        seeds = [b"game", game.table_id.as_bytes()],
        bump
    )]
    pub game: Box<Account<'info, Game>>,
    pub player: Signer<'info>,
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

#[account]
pub struct Game {
    pub table_id: String,
    pub dealer: Pubkey,
    pub pot: u64,
    pub turn_index: u8,
    pub community_cards: Vec<u8>,
    pub deck: [u8; 52],
    pub players: [Player; 6],
    pub server_seed_hash: [u8; 32],
    pub revealed_seed: Option<[u8; 32]>,
    pub client_seed_commitments: [Option<[u8; 32]>; 6],
    pub game_state: u8, // 0=Waiting, 1=PreFlop, 2=Flop, 3=Turn, 4=River, 5=Showdown
    pub last_action_timestamp: i64,
    pub deck_index: u8, // Next card position to deal from
    pub mint: Pubkey,   // SPL token mint for this table
    pub rake_bps: u16,  // Rake in basis points (0-10_000)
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
        + 100; // Added buffer for safety

    pub fn shuffle(&mut self, seed_bytes: [u8; 32]) {
        // 1. Initialize logic deck if empty/sequential
        if self.deck[0] == 0 && self.deck[1] == 0 {
            for i in 0..52 {
                self.deck[i] = i as u8;
            }
        }

        // 2. Linear Congruential Generator (LCG) Context
        // Using constants from Knuth/MMIX for 64-bit
        let mut seed = u64::from_le_bytes(seed_bytes[0..8].try_into().unwrap());
        let a: u64 = 6364136223846793005;
        let c: u64 = 1442695040888963407;

        // 3. Fisher-Yates Shuffle
        for i in (1..52).rev() {
            // Generate next pseudo-random number
            seed = seed.wrapping_mul(a).wrapping_add(c);

            // Map to range [0, i+1)
            let j = (seed % ((i + 1) as u64)) as usize;

            // Swap
            let temp = self.deck[i];
            self.deck[i] = self.deck[j];
            self.deck[j] = temp;
        }
    }

    pub fn advance_turn(&mut self) {
        // Increment turn index
        self.turn_index = (self.turn_index + 1) % 6;

        // Skip folded players (status 2) or inactive players (status 0)
        let mut skipped = 0;
        while self.players[self.turn_index as usize].status != 1 && skipped < 6 {
            self.turn_index = (self.turn_index + 1) % 6;
            skipped += 1;
        }
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default)]
pub struct Player {
    pub authority: Pubkey,
    pub chips: u64,
    pub status: u8, // 0=Empty, 1=Active, 2=Folded, 3=SittingOut
    pub current_bet: u64,
    pub hand_commitment: Option<[u8; 32]>, // hash(card1 || card2 || salt) - hidden until reveal
    pub revealed_hand: [u8; 2],            // 255 = not revealed yet
    pub sit_out_timestamp: i64,            // 0 = not sitting out, else = timestamp when sat out
    pub session_key: Option<Pubkey>,       // Temporary authorized key for gameplay transactions
}

impl Player {
    // 32 (authority) + 8 (chips) + 1 (status) + 8 (current_bet) + 33 (Option<[u8;32]>) + 2 (revealed_hand) + 8 (sit_out_timestamp) + 33 (Option<Pubkey>)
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
}

/// Event emitted when cards are dealt to a player during game start
/// This allows the client to receive their cards and salt for later reveal
#[event]
pub struct PlayerCardsDealt {
    pub game: Pubkey,
    pub player: Pubkey,
    pub card1: u8,
    pub card2: u8,
    pub salt: [u8; 8],
}
