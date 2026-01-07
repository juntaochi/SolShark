# SolShark (Hackathon Edition) 🦈

**Strategic Goal:** Build a Server-Aided Provably Fair Texas Hold'em Game on Solana in 7 Days.

## 🚀 Quick Start

### 1. Environment Setup

We have prepared a script to set up your Solana/Anchor environment:

```bash
chmod +x setup_dev_env.sh
./setup_dev_env.sh
```

### 2. Initialize Project

Once dependencies are installed:

```bash
anchor init .
```

*(Run this in the root directory)*

### 3. Architecture

- **Solana Program**: `/programs` (Rust logic)
- **Frontend**: `/app` (Next.js)
- **Agent Rules**: `.cursorrules` (Read this to understand AI prompts)

## Agent Workflow

This project uses a Multi-Agent Orchestration model:

- **Orchestrator**: Manages the `task.md` and `implementation_plan.md`.
- **Backend Agent**: Implements Anchor instructions.
- **Frontend Agent**: Implements Next.js UI.
- **QA Agent**: Writes tests and verifies fairness.

See [Implementation Plan](file:///Users/jac/.gemini/antigravity/brain/be0efe10-ec05-468f-932c-13576bbd4c2f/implementation_plan.md) for details.
