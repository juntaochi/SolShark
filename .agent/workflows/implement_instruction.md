---
description: Implement a new Anchor Instruction
---

# Workflow: Implement Anchor Instruction

This workflow guides the **Backend Agent** through adding a new instruction to the smart contract.

## 1. Specification

- Identify the instruction name (e.g., `join_game`).
- List required accounts (e.g., `Game`, `Player`, `SystemProgram`).
- Define arguments (e.g., `client_seed`).

## 2. Context Definition (Struct)

- Add the `#[derive(Accounts)]` struct in `lib.rs`.
- Define account constraints (`mut`, `seeds`, `signer`, `space`).
- **Check**: Ensure PDAs are correctly seeded to prevent unauthorized access.

## 3. Implementation (Logic)

- Write the `pub fn instruction_name(...)` in the `#[program]` module.
- Implement the core logic (state mutation, CPI transfers, checks).
- **Check**: Use `anchor_lang::prelude::*` and proper error handling (`Result<()>`).

## 4. Verification (Test)

- Create a new test case in `tests/on_chain_poker.ts`.
- Simulate the instruction call.
- Assert expected state changes (e.g., `game.players[0]` exists).
- Run `anchor test`.
