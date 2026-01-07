---
description: Create a new Frontend Component
---

# Workflow: Create Frontend Component

This workflow guides the **Frontend Agent** through creating a new React component connected to Solana.

## 1. Component Shell

- Create file: `app/src/components/[ComponentName].tsx`.
- Define props interface.
- Add basic HTML structure with Tailwind classes.

## 2. Integration

- Import `useConnection`, `useWallet` from `@solana/wallet-adapter-react`.
- If reading data: Import `useProgram` (custom hook) or fetch logic.
- If sending tx: Use `program.methods.[instruction]().rpc()`.

## 3. Story/Preview

- Add the component to `app/page.tsx` or a test page to visualize.
- Check responsiveness (Mobile/Desktop).

## 4. Polish

- Apply design tokens (Colors, Typography).
- Add loading states / error handling.
