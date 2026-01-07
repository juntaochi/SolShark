# SolShark Project Metatask: Comprehensive Roadmap
**Project**: On-Chain Poker (SolShark) - Solana Hackathon  
**Status**: MVP Completed, Privacy Enhancement & Production Readiness Required  
**Last Updated**: 2026-01-05

---

## 📊 Project Overview

### Current Status
- ✅ **Backend**: 15 core instructions implemented (verified 2026-01-06)
- ✅ **Frontend**: UI components and wallet integration complete
- ✅ **Integration**: Multi-token support ($SHARK, SOL, USDT)
- ⚠️ **Privacy**: Basic seed hash storage, but NO card privacy
- ❌ **Testing**: Limited unit tests, no integration tests
- ❌ **Deployment**: Not deployed to Devnet/Mainnet
- ❌ **Documentation**: Incomplete

### Critical Gap Identified
**⚠️ SECURITY RISK**: Player hands (`pub hand: [u8; 2]`) and deck (`pub deck: [u8; 52]`) are stored in plaintext on-chain, allowing technical players to cheat by reading game state. Current implementation does NOT match privacy design documented in `黑客松区块链开发AI辅助策略.md`.

> 📄 See [poker_to_solana_mapping.md](file:///Users/jac/.gemini/antigravity/brain/a9d9b8ef-2e04-4a84-bdfd-151c4164df71/poker_to_solana_mapping.md) for detailed Solana account behavior analysis.

---

## 🎯 Phase 0: Foundation (COMPLETED ✅)

### Day 0: Environment Setup
- [x] Install Prerequisites (Rust, Solana CLI, Anchor CLI)
- [x] Initialize Git repository
- [x] Set up Anchor workspace (`anchor init`)
- [x] Set up Next.js Frontend (`create-solana-dapp`)
- [x] Create `.cursorrules` for AI context

### Day 1-3: MVP Backend
- [x] Define `Game` and `Player` account structures
- [x] Implement `initialize`, `join_game`, `start_game` instructions
- [x] Implement `place_bet`, `fold`, `check_call` instructions
- [x] Implement `timeout_player` mechanism
- [x] Implement deterministic shuffle (LCG + Fisher-Yates)

### Day 4-5: MVP Frontend & Integration
- [x] Basic UI components (`PokerTable`, `Card`, `ActionMenu`)
- [x] Wallet connection (Solana Wallet Adapter)
- [x] `usePokerGame` hook for contract interaction
- [x] Multi-token support (SOL, USDT, $SHARK)
- [x] Gasless transactions for $SHARK (fee payer relayer)

---

## 🔐 Phase 1: Privacy & Security Implementation (CRITICAL)

### **Option B: Complete Privacy Solution** 🚨 HIGH PRIORITY

#### 1.1 Backend: Seed Commitment & Reveal System
**Goal**: Implement proper Commit-Reveal scheme for provable fairness

- [ ] **Task 1.1.1**: Add `reveal_seed` instruction
  ```rust
  pub fn reveal_seed(
      ctx: Context<RevealSeed>,
      server_seed: [u8; 32],
  ) -> Result<()>
  ```
  - Verify `hash(server_seed) == game.server_seed_hash`
  - Store `game.revealed_seed = Some(server_seed)`
  - Emit event for off-chain verification

- [x] **Task 1.1.2**: `start_game` accepts `client_seeds: [[u8; 32]; 6]` (Backend done, frontend wired)
  ```rust
  pub fn start_game(
      ctx: Context<StartGame>,
      server_seed: [u8; 32],    // Original seed
      client_seed: [u8; 32],    // NEW: Player-provided seed
  ) -> Result<()>
  ```
  - Verify server seed matches stored hash
  - Mix seeds: `final_seed = hash(server_seed || client_seed || game_id)`
  - Use final_seed for shuffle

- [ ] **Task 1.1.3**: Add `commit_client_seed` instruction
  - Players commit their seed hash before game starts
  - Store in `Game` account: `client_seed_commitments: [Option<[u8; 32]>; 6]`

**Estimated Time**: 4-6 hours  
**Priority**: 🔴 CRITICAL

---

#### 1.2 Backend: Card Privacy (Commit-Reveal for Hands)
**Goal**: Hide player hands until showdown

- [ ] **Task 1.2.1**: Refactor `Player` struct
  ```rust
  pub struct Player {
      pub authority: Pubkey,
      pub chips: u64,
      pub status: u8,
      pub current_bet: u64,
      
      // REMOVE: pub hand: [u8; 2],
      
      // ADD: Commitment-based hand storage
      pub hand_commitments: [Option<[u8; 32]>; 2],  // Hash of each card
      pub hand_salts: [Option<[u8; 32]>; 2],        // Salts (kept private by player)
      pub revealed_hand: [Option<u8>; 2],           // Revealed only at showdown
  }
  ```

- [ ] **Task 1.2.2**: Implement `deal_cards_committed` instruction
  - Replace `start_game` card dealing logic
  - For each player:
    ```rust
    let card = game.deck[index];
    let salt = generate_salt(player.key(), index);
    player.hand_commitments[i] = Some(hash(&[card, salt]));
    // Salt communicated to player via event (encrypted)
    ```

- [ ] **Task 1.2.3**: Implement `reveal_hand` instruction
  ```rust
  pub fn reveal_hand(
      ctx: Context<RevealHand>,
      card_index: u8,      // 0 or 1
      card_value: u8,      // 0-51
      salt: [u8; 32],
  ) -> Result<()>
  ```
  - Verify: `hash(card_value || salt) == hand_commitments[card_index]`
  - Store: `revealed_hand[card_index] = Some(card_value)`
  - Can only be called during showdown phase

- [ ] **Task 1.2.4**: Update `Game` struct to track showdown state
  ```rust
  pub game_phase: u8,  // 0=Waiting, 1=PreFlop, 2=Flop, 3=Turn, 4=River, 5=Showdown
  ```

**Estimated Time**: 1.5-2 days  
**Priority**: 🔴 CRITICAL

---

#### 1.3 Backend: Deck Privacy (Optional Enhancement)
**Goal**: Don't store entire deck on-chain

- [ ] **Task 1.3.1**: Remove `pub deck: [u8; 52]` from `Game` struct
- [ ] **Task 1.3.2**: Store only `deck_seed: [u8; 32]`
- [ ] **Task 1.3.3**: Generate cards on-demand using deterministic function
  ```rust
  fn get_card_at_index(seed: [u8; 32], index: u8) -> u8 {
      // Regenerate deck using LCG, return card at position
  }
  ```

**Estimated Time**: 4-6 hours  
**Priority**: 🟡 MEDIUM (can defer if time-limited)

---

#### 1.4 Testing: Privacy Verification
- [ ] **Task 1.4.1**: Write Anchor test for seed commitment flow
  - Test: Cannot start game with wrong seed
  - Test: Client seed properly mixed into final seed
  - Test: Seed reveal verification works

- [ ] **Task 1.4.2**: Write Anchor test for hand commitment flow
  - Test: Hand commitments created correctly
  - Test: Cannot reveal with wrong card/salt
  - Test: Showdown properly reveals all hands

- [ ] **Task 1.4.3**: Security audit checklist
  - [ ] Verify no plaintext cards stored before showdown
  - [ ] Verify seeds cannot be manipulated post-commitment
  - [ ] Verify all hash functions use proper domain separation

**Estimated Time**: 1 day  
**Priority**: 🔴 CRITICAL

---

## 🎨 Phase 2: Frontend Privacy Integration

### 2.1 Client-Side Seed Management
- [ ] **Task 2.1.1**: Generate client seed in browser
  ```typescript
  const clientSeed = crypto.getRandomValues(new Uint8Array(32));
  localStorage.setItem('poker_client_seed', base58.encode(clientSeed));
  ```

- [ ] **Task 2.1.2**: Update `usePokerGame.ts` - `startGame` function
  - Send both server & client seeds
  - Display warning if user hasn't committed client seed

- [ ] **Task 2.1.3**: Implement seed storage UI
  - Show "Your Client Seed" in settings
  - Allow players to verify/regenerate seed

**Estimated Time**: 4-6 hours

---

### 2.2 Hand Privacy UI
- [ ] **Task 2.2.1**: Update `Card` component
  - Show "🔒 Committed" instead of card faces until revealed
  - Add reveal animation for showdown

- [ ] **Task 2.2.2**: Implement reveal flow in `usePokerGame.ts`
  ```typescript
  async revealHand(cardIndex: 0 | 1) {
      const { card, salt } = getStoredCard(cardIndex);
      await program.methods.revealHand(cardIndex, card, salt).rpc();
  }
  ```

- [ ] **Task 2.2.3**: Secure card storage in browser
  - Store player's actual cards + salts in `sessionStorage` (NOT in URL/localStorage)
  - Clear on page close for security

**Estimated Time**: 1 day

---

### 2.3 Fairness Verification UI (From Original Day 6)
- [ ] **Task 2.3.1**: Implement JavaScript shuffle verifier
  ```typescript
  function verifyDeck(seed: Uint8Array): number[] {
      // Replicate Rust LCG logic
      return fisherYatesShuffle(seed);
  }
  ```

- [ ] **Task 2.3.2**: Create "Verify Fairness" modal
  - Input: Server seed (revealed after game)
  - Input: Client seed (from localStorage)
  - Output: Side-by-side comparison of:
    - Expected deck (calculated in browser)
    - Actual deck (from game history)
  - Show ✅ "VERIFIED FAIR" or ❌ "MISMATCH DETECTED"

- [ ] **Task 2.3.3**: Add verification button to game history
  - Available only after `reveal_seed` called
  - Link to block explorer for on-chain proof

**Estimated Time**: 1 day

---

## 🧪 Phase 3: Comprehensive Testing

### 3.1 Backend Integration Tests
- [ ] **Task 3.1.1**: Full game flow test
  ```typescript
  // tests/full_game.ts
  describe("Complete Poker Game", () => {
      it("should play a 2-player game from start to showdown", async () => {
          // Initialize -> Join -> Start -> Betting rounds -> Showdown -> Reveal
      });
  });
  ```

- [ ] **Task 3.1.2**: Edge case tests
  - [ ] Test: All players fold except one
  - [ ] Test: Player timeout mechanism
  - [ ] Test: Insufficient chips for bet
  - [ ] Test: Invalid reveals rejected

- [ ] **Task 3.1.3**: Security tests
  - [ ] Test: Cannot read opponent's unrevealed hands
  - [ ] Test: Cannot manipulate seed after commitment
  - [ ] Test: Replay attack prevention

**Estimated Time**: 2 days

---

### 3.2 Frontend E2E Tests
- [ ] **Task 3.2.1**: Set up Playwright/Cypress
- [ ] **Task 3.2.2**: Test wallet connection flow
- [ ] **Task 3.2.3**: Test game initialization and joining
- [ ] **Task 3.2.4**: Test betting UI interactions
- [ ] **Task 3.2.5**: Test fairness verification modal

**Estimated Time**: 1 day

---

### 3.3 Performance & Load Testing
- [ ] **Task 3.3.1**: Benchmark transaction costs
  - Measure CU (Compute Units) for each instruction
  - Optimize if any instruction > 200k CU

- [ ] **Task 3.3.2**: Multi-table stress test
  - Simulate 10+ concurrent games
  - Monitor RPC performance

**Estimated Time**: 0.5 day

---

## 🚀 Phase 4: Deployment & DevOps

### 4.1 Devnet Deployment
- [ ] **Task 4.1.1**: Configure Anchor.toml for Devnet
  ```toml
  [provider]
  cluster = "Devnet"
  wallet = "~/.config/solana/devnet.json"
  ```

- [ ] **Task 4.1.2**: Deploy program to Devnet
  ```bash
  anchor build
  anchor deploy --provider.cluster devnet
  ```

- [ ] **Task 4.1.3**: Verify deployment
  - [ ] Check program ID on Solana Explorer
  - [ ] Test all instructions via Anchor client

- [ ] **Task 4.1.4**: Update frontend environment variables
  ```env
  NEXT_PUBLIC_PROGRAM_ID=<deployed_program_id>
  NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com
  ```

**Estimated Time**: 4 hours

---

### 4.2 Frontend Deployment
- [ ] **Task 4.2.1**: Deploy to Vercel/Netlify
  - Configure build settings for Next.js
  - Set environment variables in platform dashboard

- [ ] **Task 4.2.2**: Set up custom domain (optional)
  - Configure DNS records
  - Enable HTTPS

- [ ] **Task 4.2.3**: CDN & Performance optimization
  - Enable edge caching for static assets
  - Optimize images with Next.js Image component

**Estimated Time**: 2-3 hours

---

### 4.3 Mainnet Preparation (Post-Hackathon)
- [ ] **Task 4.3.1**: Security audit
  - [ ] External code review (or self-audit with checklist)
  - [ ] Fuzzing tests for edge cases

- [ ] **Task 4.3.2**: Economic model finalization
  - [ ] Set final rake percentages
  - [ ] Test $SHARK tokenomics

- [ ] **Task 4.3.3**: Mainnet deployment
  - [ ] Deploy with program upgrade authority
  - [ ] Monitor first 24 hours closely

**Estimated Time**: 1 week (post-hackathon)

---

## 📚 Phase 5: Documentation & Demo

### 5.1 Technical Documentation
- [ ] **Task 5.1.1**: Update README.md
  - Architecture overview
  - Privacy implementation details
  - Smart contract instruction reference
  - Frontend integration guide

- [ ] **Task 5.1.2**: Create SECURITY.md
  - Threat model
  - Privacy guarantees
  - Responsible disclosure policy

- [ ] **Task 5.1.3**: API documentation
  - Document all public functions in `usePokerGame.ts`
  - Add JSDoc comments to components

**Estimated Time**: 1 day

---

### 5.2 User Documentation
- [ ] **Task 5.2.1**: Create user guide
  - How to connect wallet
  - How to play a game
  - How to verify fairness

- [ ] **Task 5.2.2**: FAQ document
  - Common questions about privacy
  - Troubleshooting guide

**Estimated Time**: 0.5 day

---

### 5.3 Demo Preparation
- [ ] **Task 5.3.1**: Record demo video (5-10 minutes)
  - Part 1: Problem statement
  - Part 2: Technical solution (privacy focus)
  - Part 3: Live demo walkthrough
  - Part 4: Fairness verification demo

- [ ] **Task 5.3.2**: Create presentation deck
  - Slides: Problem, Solution, Architecture, Demo, Roadmap
  - Emphasize privacy innovation

- [ ] **Task 5.3.3**: Prepare talking points
  - Why Solana vs EVM
  - How privacy works (accessible to non-technical judges)
  - Future roadmap

**Estimated Time**: 1 day

---

## 🎯 Phase 6: Post-Hackathon Enhancements (Optional)

### 6.1 Advanced Features
- [ ] Multi-table tournaments
- [ ] Leaderboard system
- [ ] Replay system (historical games)
- [ ] Chat functionality (with moderation)

### 6.2 Token Economics
- [ ] $SHARK liquidity pool on DEX
- [ ] Staking rewards for platform users
- [ ] Governance for rake changes

### 6.3 Mobile App
- [ ] React Native wrapper
- [ ] Mobile-optimized UI
- [ ] Push notifications for turns

---

## 📅 Recommended Timeline

### **Week 1: Privacy Implementation (CRITICAL)**
- **Days 1-3**: Backend privacy (Phase 1.1-1.2)
- **Days 4-5**: Frontend privacy integration (Phase 2.1-2.2)
- **Day 6**: Testing privacy features (Phase 1.4)
- **Day 7**: Fairness verification UI (Phase 2.3)

### **Week 2: Testing & Deployment**
- **Days 8-9**: Integration & E2E tests (Phase 3)
- **Day 10**: Devnet deployment (Phase 4.1)
- **Day 11**: Frontend deployment (Phase 4.2)
- **Day 12**: Documentation (Phase 5.1-5.2)
- **Days 13-14**: Demo preparation (Phase 5.3)

---

## ✅ Acceptance Criteria

### Must Have (MVP+)
- [x] ~~Basic game mechanics working~~ ✅ DONE
- [ ] **Seed commitment-reveal fully implemented** 🚨 CRITICAL
- [ ] **Hand commitments hide cards until showdown** 🚨 CRITICAL
- [ ] Fairness verification UI functional
- [ ] Deployed to Devnet and publicly accessible
- [ ] Demo video recorded

### Should Have
- [ ] Full integration test suite (80%+ coverage)
- [ ] Comprehensive README and user guide
- [ ] Performance benchmarks documented

### Nice to Have
- [ ] Professional UI polish
- [ ] Mobile-responsive design
- [ ] Multi-language support

---

## 🚨 Critical Risks & Mitigation

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|------------|
| **Privacy implementation takes too long** | High - Cannot claim "provably fair" | Medium | Start immediately (today), allocate 1 full week |
| **Complexity causes bugs** | High - Game becomes unplayable | Medium | Incremental testing after each task |
| **Judges don't understand privacy value** | Medium - Lower score | High | Create visual demo of "before/after" verification |
| **Devnet deployment fails** | Medium - Cannot demo live | Low | Test deployment early (Day 10) |
| **Time overrun** | High - Miss deadline | Medium | Cut Phase 6 features, focus on Phases 1-5 only |

---

## 📞 Success Metrics

- [ ] **Technical**: All cards remain hidden until proper reveal
- [ ] **Technical**: Seed verification passes 100% of test cases
- [ ] **UX**: Non-technical user can verify fairness within 2 minutes
- [ ] **Performance**: Game transactions finalize within 1 second on Devnet
- [ ] **Demo**: Judges award high marks for innovation

---

## 🔄 Version History

- **v1.0** (2026-01-05): Initial metatask (MVP only)
- **v2.0** (2026-01-05): Complete overhaul with Option B privacy implementation, comprehensive testing, deployment plan, and documentation requirements

---

## 📝 Notes

**Current Gap**: The biggest gap between design and implementation is **card privacy**. The `黑客松区块链开发AI辅助策略.md` document promises that "牌面数据不直接存储在链上" (card data is not directly stored on-chain), but current code stores `player.hand: [u8; 2]` in plaintext.

**Priority**: Phase 1 (Privacy Implementation) must be completed before any deployment or demo. Without it, the project cannot claim to be "provably fair poker" - it's just "transparent poker" where everyone can see everyone's cards.

**Accountability**: This metatask should be reviewed weekly. Mark tasks as complete only after verification (tests pass, code reviewed, documentation updated).
