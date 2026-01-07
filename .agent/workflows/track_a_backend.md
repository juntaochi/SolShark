---
description: Track A - Backend Gameplay Instructions
---

# 🔴 Track A: Backend Implementation Workflow

Complete these gameplay instructions in `programs/on_chain_poker/src/lib.rs`

---

## Task 1: Implement `place_bet` Instruction

**Status**: ✅ COMPLETE (Already implemented)

**Verification**:

```bash
cd /Users/jac/Repos/on-chain-poker
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
anchor build
```

---

## Task 2: Implement `fold` Instruction

### Step 1: Add instruction to `#[program]` module

```rust
pub fn fold(ctx: Context<Fold>) -> Result<()> {
    let game = &mut ctx.accounts.game;
    let player_pubkey = ctx.accounts.player.key();

    let mut player_found = false;
    for i in 0..6 {
        if game.players[i].authority == player_pubkey && game.players[i].status == 1 {
            game.players[i].status = 2; // 2 = Folded
            player_found = true;
            msg!("Player {} folded", player_pubkey);
            break;
        }
    }

    require!(player_found, PokerError::PlayerNotFound);
    Ok(())
}
```

### Step 2: Add context struct

```rust
#[derive(Accounts)]
pub struct Fold<'info> {
    #[account(mut)]
    pub game: Account<'info, Game>,
    pub player: Signer<'info>,
}
```

### Step 3: Build

```bash
anchor build
```

---

## Task 3: Implement `check_call` Instruction

### Step 1: Add instruction

```rust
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
        if game.players[i].authority == player_pubkey && game.players[i].status == 1 {
            let call_amount = max_bet.saturating_sub(game.players[i].current_bet);
            
            if call_amount > 0 {
                require!(game.players[i].chips >= call_amount, PokerError::InsufficientChips);
                game.players[i].chips -= call_amount;
                game.players[i].current_bet += call_amount;
                game.pot += call_amount;
                msg!("Player {} called {}", player_pubkey, call_amount);
            } else {
                msg!("Player {} checked", player_pubkey);
            }
            
            player_found = true;
            break;
        }
    }

    require!(player_found, PokerError::PlayerNotFound);
    Ok(())
}
```

### Step 2: Add context

```rust
#[derive(Accounts)]
pub struct CheckCall<'info> {
    #[account(mut)]
    pub game: Account<'info, Game>,
    pub player: Signer<'info>,
}
```

---

## Task 4: Implement `next_turn` Instruction

### Step 1: Add instruction

```rust
pub fn next_turn(ctx: Context<NextTurn>) -> Result<()> {
    let game = &mut ctx.accounts.game;
    
    // Increment turn index
    game.turn_index = (game.turn_index + 1) % 6;
    
    // Skip folded players
    let mut skipped = 0;
    while game.players[game.turn_index as usize].status != 1 && skipped < 6 {
        game.turn_index = (game.turn_index + 1) % 6;
        skipped += 1;
    }
    
    msg!("Turn advanced to player index {}", game.turn_index);
    Ok(())
}
```

### Step 2: Add context

```rust
#[derive(Accounts)]
pub struct NextTurn<'info> {
    #[account(mut)]
    pub game: Account<'info, Game>,
}
```

---

## Final Verification

```bash
# Build everything
anchor build

# Run tests (if available)
anchor test --skip-build
```

**Expected Result**: All instructions compile without errors
