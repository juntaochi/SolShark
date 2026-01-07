---
description: Orchestrator - Project Status Validation & Sync
---

# 🎯 Orchestrator Workflow: Project Status Validation

This workflow guides the **Orchestrator Agent** to validate and synchronize project tracking documents with actual codebase status.

---

## Role: Orchestrator Agent Guidelines

### Core Responsibilities
1. **Strategic Oversight**: Maintain high-level view of project architecture and progress
2. **Document Synchronization**: Ensure task.md reflects actual implementation status
3. **Bottleneck Detection**: Identify blocked tracks or misaligned priorities
4. **Resource Allocation**: Recommend which tracks need attention

### Operating Principles
- **Trust but Verify**: Don't assume task status; check actual code/files
- **Bottom-Up Validation**: Start from concrete artifacts, work up to task list
- **Context-Aware**: Consider project strategy (黑客松区块链开发AI辅助策略.md)
- **Actionable Reporting**: Provide clear next steps, not just status

---

## Workflow Steps

### Step 1: Read Project Strategy Context

**File**: `/Users/jac/Repos/on-chain-poker/黑客松区块链开发AI辅助策略.md`

**Extract**:
- [ ] Project goal (Server-Aided Provably Fair Poker on Solana)
- [ ] Technical constraints (7-day hackathon timeline)
- [ ] Architecture decisions (Anchor framework, Next.js frontend)
- [ ] Success criteria for MVP

**Questions to Answer**:
- What is the minimum viable feature set?
- Which components are "must-have" vs "nice-to-have"?
- Are there any tech stack decisions that impact current work?

---

### Step 2: Analyze Project Architecture

**Files to Review**:
```bash
# Backend (Smart Contract)
programs/on_chain_poker/src/lib.rs

# Frontend (UI)
app/components/*.tsx
app/hooks/*.ts
app/app/page.tsx

# Integration
app/hooks/usePokerGame.ts
```

**Verification Checklist**:

#### 🔴 Backend Track
- [ ] Count implemented instructions (grep `pub fn` in lib.rs)
- [ ] Check for compilation errors (`anchor build`)
- [ ] Verify error handling (custom `PokerError` enum)
- [ ] Confirm PDA usage for game accounts

#### 🟢 Frontend Track  
- [ ] List existing components (`ls app/components/`)
- [ ] Check component integration in `page.tsx`
- [ ] Verify Tailwind CSS usage
- [ ] Confirm responsive design patterns

#### 🔵 Integration Track
- [ ] Verify `usePokerGame` hook exists
- [ ] Check if IDL is generated (`target/idl/`)
- [ ] Confirm Anchor client usage (`@coral-xyz/anchor`)
- [ ] Validate wallet adapter integration

---

### Step 3: Cross-Reference with metatask.md

**File**: `/Users/jac/Repos/on-chain-poker/metatask.md`

**Validation Method**:
For each task marked `[x]` or `[/]`, verify:
1. **File exists**: Does the claimed file/component exist?
2. **Code complete**: Is the implementation non-trivial (>50 lines)?
3. **Integration verified**: Is it imported/used elsewhere?

**Example**:
```markdown
Task claims: [x] `place_bet` - Transfer chips to pot

Validation:
✓ grep "pub fn place_bet" programs/on_chain_poker/src/lib.rs
✓ Check for PlaceBet context struct
✓ Verify pot increment logic exists
```

---

### Step 4: Identify Discrepancies

**Common Patterns**:

#### Over-Reporting (Task marked complete but incomplete)
- Task: `[x] PokerTable component`
- Reality: File exists but only has placeholder div
- **Action**: Change to `[/]` in-progress

#### Under-Reporting (Implementation done but task not updated)
- Task: `[ ] fold instruction`
- Reality: `pub fn fold()` exists and compiles
- **Action**: Change to `[x]` complete

#### Stale Status (Task is "in progress" but actually complete)
- Task: `[/] Wire buttons to instructions`
- Reality: All onClick handlers call hook functions
- **Action**: Change to `[x]` complete

---

### Step 5: Generate Sync Report

**Template**:

```markdown
# Project Status Sync Report

## Summary
- Total Tasks: [COUNT]
- Marked Complete: [COUNT] ([%])
- Verified Complete: [COUNT] ([%])
- Discrepancies Found: [COUNT]

## Track Status

### 🔴 Backend (Smart Contract)
Claimed: [X/Y tasks complete]
Actual: [X/Y verified]
Discrepancies:
- [List any mismatches]

### 🟢 Frontend (UI)
Claimed: [X/Y tasks complete]
Actual: [X/Y verified]
Discrepancies:
- [List any mismatches]

### 🔵 Integration
Claimed: [X/Y tasks complete]
Actual: [X/Y verified]
Discrepancies:
- [List any mismatches]

## Recommended Updates

### metatask.md Changes
```diff
- [ ] Example incomplete task
+ [x] Example completed task

- [x] Example over-reported task
+ [/] Example actually in-progress task
```

## Next Priorities

Based on the hackathon timeline and strategy:
1. [Priority 1 with reasoning]
2. [Priority 2 with reasoning]
3. [Priority 3 with reasoning]
```

---

### Step 6: Generate Parallel Agent Instructions

**Based on metatask.md incomplete items**, create detailed agent-specific work orders.

#### 🚀 Parallel Execution Strategy (Codex 1:1:1)
To maximize throughput during the hackathon, follow the **1:1:1 Mapping Rule**:
- **1 Work Order File**
- **1 Dedicated Terminal**
- **1 Codex Instance (Model 5.2)**

**Scaling Guidelines**:
- **Total Work Orders**: Maximum of 3 per sprint (Backend, Frontend, Integration).
- **Total Terminals**: 3 separate terminal sessions.
- **Total Codex Instances**: 3 independent processes running in parallel.
- **Model Requirement**: All instances MUST use **Codex 5.2** (or specified 5.2-compatible model).

#### Template for Agent Instructions

```markdown
## Agent Work Orders (Generated from metatask.md)

### 🔴 Backend Agent: [Task Name]

**Context**:
- Current Status: [from metatask.md]
- Prerequisites: [dependencies completed]
- Related Files: [list]

**Objective**:
[1-2 sentence goal]

**Detailed Steps**:
1. [Step 1 with file path]
2. [Step 2 with code location]
3. [Step 3 with verification command]

**Acceptance Criteria**:
- [ ] Code compiles (`anchor build`)
- [ ] Logic implemented (not skeleton)
- [ ] Error handling added
- [ ] Integrated with existing code

**Estimated Time**: [X minutes]

**Blocker Risk**: [Low/Medium/High]
- If High: [explanation and mitigation]

---

### 🟢 Frontend Agent: [Task Name]

**Context**:
- Current Status: [from metatask.md]
- Design Requirements: [UX considerations]
- Related Components: [list]

**Objective**:
[1-2 sentence goal]

**Detailed Steps**:
1. Create component: `app/components/[Name].tsx`
2. Implement props interface
3. Add to parent component
4. Style with Tailwind CSS
5. Test in browser

**Acceptance Criteria**:
- [ ] Component renders without errors
- [ ] Props properly typed
- [ ] Responsive design (mobile/desktop)
- [ ] Integrated in page flow

**Estimated Time**: [X minutes]

**Blocker Risk**: [Low/Medium/High]

---

### 🔵 Integration Agent: [Task Name]

**Context**:
- Current Status: [from metatask.md]
- Backend Dependencies: [instruction names]
- Frontend Dependencies: [component names]

**Objective**:
[1-2 sentence goal]

**Detailed Steps**:
1. Update `usePokerGame` hook
2. Add new RPC call
3. Wire to component
4. Handle loading/error states
5. Test with local validator

**Acceptance Criteria**:
- [ ] Hook function implemented
- [ ] Component calls hook
- [ ] Transaction confirmed on-chain
- [ ] UI updates on success

**Estimated Time**: [X minutes]

**Blocker Risk**: [Low/Medium/High]
```

#### Prioritization Logic

When generating work orders:
1. **Critical Path First**: Tasks blocking other tracks
2. **Low-Hanging Fruit**: Quick wins for morale
3. **High-Risk Items**: Address technical uncertainty early
4. **Parallelizable**: Spread across agents to maximize throughput

#### Example: Auto-Generation from metatask.md

```markdown
Input (metatask.md):
- [ ] Implement deal cards logic

Output (Agent Instructions):

### 🔴 Backend Agent: Deal Cards Logic

**Context**:
- Status: Not started
- Prerequisites: ✅ Shuffle implemented, ✅ Game initialized
- Related: `lib.rs`, `Game` struct

**Objective**:
Implement `deal_cards` instruction to distribute cards to players from the shuffled deck.

**Steps**:
1. Add `pub fn deal_cards(ctx: Context<DealCards>)` in lib.rs
2. Pop cards from `game.deck` array
3. Assign to `game.players[i].hand` (need to add `hand` field to Player struct)
4. Add `DealCards` context struct
5. Build: `anchor build`

**Acceptance**:
- [x] Compiles
- [x] Deck decrements by (num_players * 2)
- [x] Each player has 2 cards
- [x] Error if deck insufficient

**Time**: 30 min | **Risk**: Low
```

---

### Step 7: Update metatask.md (If Authorized)

**Process**:
1. Present sync report to user
2. Present generated agent instructions
3. Get approval for changes
4. Apply updates to metatask.md
5. Commit changes with descriptive message

**Note**: Always request user approval before modifying metatask.md

---

## Output Format for Orchestrator

When running this workflow, produce:

### Part 1: Validation Report
```markdown
# Status Sync Report

**Accuracy**: 92% (23/25 tasks correctly marked)

**Discrepancies**:
- Line 34: `[x] PokerTable` → Should be `[/]` (missing player hand display)
- Line 45: `[ ] fold` → Should be `[x]` (implemented and tested)

**Recommendation**: Update metatask.md before proceeding
```

### Part 2: Parallel Work Orders
```markdown
# Parallel Agent Instructions (Next Sprint)

Based on metatask.md analysis, here are 3 parallelizable work packages:

## 🔴 Backend: Implement `deal_cards` (30 min, Low risk)
[Full spec as per template above]

## 🟢 Frontend: Add `PlayerHand` component (20 min, Low risk)
[Full spec as per template above]

## 🔵 Integration: Wire deal button (15 min, Medium risk - depends on Backend)
[Full spec as per template above]

**Execution Strategy**: 
1. Split into 3 files: `order_backend.md`, `order_frontend.md`, `order_integration.md`.
2. Open 3 terminals.
3. Run in parallel:
   - Terminal 1: `codex --model 5.2 "$(cat order_backend.md)"`
   - Terminal 2: `codex --model 5.2 "$(cat order_frontend.md)"`
   - Terminal 3: `codex --model 5.2 "$(cat order_integration.md)"`
```

### Part 3: Recommended Action
```
Priority: Fix discrepancies first (5 min)
Then: Execute parallel sprint (65 min total, 45 min wall time with parallelization)
Blocker: None identified
```

---

## Anti-Patterns to Avoid

### ❌ DON'T: Assume based on file names
```
Bad: "place_bet.rs exists → must be complete"
Good: "place_bet.rs has 200 lines and test coverage → complete"
```

### ❌ DON'T: Over-rely on timestamps
```
Bad: "Last modified yesterday → probably done"
Good: "Code compiles + integrated → done"
```

### ❌ DON'T: Skip verification for "obvious" tasks
```
Bad: "User said it's done → mark complete"
Good: "User said it's done → verify then mark complete"
```

### ❌ DON'T: Generate vague agent instructions
```
Bad: "Frontend Agent: Make the UI better"
Good: "Frontend Agent: Add PlayerHand component showing 2 cards with flip animation"
```

---

## Agent Instruction Quality Checklist

Each generated work order must have:
- ✅ Specific file paths (no "update relevant files")
- ✅ Concrete acceptance criteria (no "look good")
- ✅ Time estimate (helps with sprint planning)
- ✅ Risk assessment (identifies blockers early)
- ✅ Dependency tracking (prevents wasted work)

---

## Example Execution

### Scenario: Validating "place_bet" instruction

**Step 1**: Check code
```bash
grep -n "pub fn place_bet" programs/on_chain_poker/src/lib.rs
# Result: Line 68: pub fn place_bet(ctx: Context<PlaceBet>, amount: u64)
```

**Step 2**: Verify logic depth
```bash
wc -l <<< $(sed -n '/pub fn place_bet/,/^    }/p' programs/on_chain_poker/src/lib.rs)
# Result: 35 lines (substantive implementation)
```

**Step 3**: Check integration
```bash
grep -r "placeBet" app/
# Result: app/hooks/usePokerGame.ts uses it
```

**Conclusion**: ✅ Mark as `[x]` complete in metatask.md