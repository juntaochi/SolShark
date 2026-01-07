# 🎯 Parallel Development - Quick Start

This directory contains three independent workflow files for parallel development:

## Workflows

### 🔴 [Track A: Backend](./track_a_backend.md)

- **Focus**: Smart contract instructions (`place_bet`, `fold`, `check_call`, `next_turn`)
- **Tech**: Rust, Anchor Framework
- **Location**: `programs/on_chain_poker/src/lib.rs`
- **Verification**: `anchor build && anchor test`

### 🟢 [Track B: Frontend](./track_b_frontend.md)

- **Focus**: UI components (`PokerTable`, `Card`, `ActionMenu`)
- **Tech**: React, TypeScript, Tailwind CSS
- **Location**: `app/components/`
- **Verification**: `npm run dev` → `http://localhost:3000`

### 🔵 [Track C: Integration](./track_c_integration.md)

- **Focus**: Connect wallet to smart contract
- **Tech**: Anchor Client, Solana Web3.js
- **Location**: `app/hooks/usePokerGame.ts`
- **Verification**: End-to-end test with local validator

## Execution Strategy

You can execute these **in any order** or **simultaneously**:

```bash
# Terminal 1: Backend
cd programs/on_chain_poker/src
# Follow track_a_backend.md

# Terminal 2: Frontend  
cd app/components
# Follow track_b_frontend.md

# Terminal 3: Integration
cd app/hooks
# Follow track_c_integration.md
```

## Dependencies

- **Track A → Track C**: Integration needs compiled program IDL
- **Track B → Track C**: Components need to be imported by integration
- **Track A ← Track B**: Independent (no dependency)

## Recommended Sequence

If working solo, follow this order:

1. **Track A** (Backend) - Get instructions working first
2. **Track B** (Frontend) - Build components while testing backend
3. **Track C** (Integration) - Wire everything together

If working with a team:

- **Person 1**: Track A + Track C
- **Person 2**: Track B
- **Sync**: After Track B completes components, integrate with Track C
