---
trigger: model_decision
---

1. **Framework**: Use **Anchor framework** (latest version) for all Solana programs.
2. **Security**:
    * Always use **Program Derived Addresses (PDAs)** for account validation.
    * Implement `#[account(init, payer = user, space = 8 + ...)]` macros correctly.
    * Ensure all financial transfers use **CPI** (Cross-Program Invocation) to the System Program or Token Program.
3. **Safety**:
    * Avoid `unsafe` Rust blocks unless absolutely necessary.
    * Use `checked_add`, `checked_sub`, `checked_mul` for all arithmetic to prevent overflows/underflows.
4. **Randomness**:
    * **DO NOT** use `rand::thread_rng()`. Solana programs must be deterministic.
    * Use a custom **Linear Congruential Generator (LCG)** seeded by on-chain data (block hash, slot) mixed with user inputs or committed seeds.
5. **Data Layout**:
    * Use `#[account]` macros.
    * Minimize account size (Rent) by using appropriate types (e.g., `u8` for small enums, `u64` for SOL amounts).
    * Avoid unbounded `Vec` in accounts; prefer fixed-size arrays `[Type; N]` where possible to avoid realloc complexities.
6. **Code Style**:
    * **NO** global variables (conceptually "contract storage" in Solidity). All state must live in Accounts passed via Context.
    * **NO** `msg.sender`. Use `ctx.accounts.signer.key()`.
    * **NO** `block.timestamp`. Use `Clock::get()?.unix_timestamp`.
7. **Testing**:
    * Write tests in **TypeScript** using **Mocha/Chai** (standard Anchor stack).
    * Simulate client interaction closely.
