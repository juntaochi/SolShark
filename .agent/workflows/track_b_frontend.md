---
description: Track B - Frontend UI Components
---

# 🟢 Track B: Frontend Implementation Workflow

Build UI components in `app/components/` and `app/app/`

---

## Task 1: Create `Card` Component

**Status**: ✅ COMPLETE (Already created at `app/components/Card.tsx`)

**Verification**:

- Check file exists: `ls app/components/Card.tsx`

---

## Task 2: Create `PokerTable` Component

### Step 1: Create file `app/components/PokerTable.tsx`

```typescript
import React from 'react';
import { Card } from './Card';

interface Player {
  authority: string;
  chips: number;
  status: number;
  currentBet: number;
}

interface GameState {
  dealer: string;
  pot: number;
  turnIndex: number;
  players: Player[];
  gameState: number;
}

interface PokerTableProps {
  game: GameState | null;
  loading: boolean;
}

export const PokerTable: React.FC<PokerTableProps> = ({ game, loading }) => {
  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-white text-xl">Loading game state...</div>
      </div>
    );
  }

  if (!game) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-white text-xl">No game found. Initialize a game first.</div>
      </div>
    );
  }

  const activePlayers = game.players.filter(p => p.status === 1);

  return (
    <div className="relative w-full max-w-4xl mx-auto">
      {/* Pot Display */}
      <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-10">
        <div className="bg-green-800 border-4 border-yellow-500 rounded-full w-32 h-32 flex flex-col items-center justify-center shadow-2xl">
          <span className="text-yellow-300 text-xs uppercase tracking-wider">Pot</span>
          <span className="text-white text-2xl font-bold">{(game.pot / 1e9).toFixed(2)}</span>
          <span className="text-yellow-300 text-xs">SOL</span>
        </div>
      </div>

      {/* Players */}
      <div className="grid grid-cols-3 gap-4 p-8 bg-green-900 rounded-3xl border-8 border-green-950 shadow-2xl min-h-96">
        {activePlayers.map((player, idx) => (
          <div
            key={player.authority}
            className={`p-4 rounded-xl ${
              game.turnIndex === idx ? 'bg-yellow-600 ring-4 ring-yellow-400' : 'bg-green-700'
            } shadow-lg`}
          >
            <div className="text-white text-xs truncate mb-2">
              {player.authority.slice(0, 6)}...{player.authority.slice(-4)}
            </div>
            <div className="flex justify-between items-center">
              <div>
                <div className="text-green-200 text-xs">Chips</div>
                <div className="text-white font-bold">{(player.chips / 1e9).toFixed(2)} SOL</div>
              </div>
              {player.currentBet > 0 && (
                <div>
                  <div className="text-yellow-200 text-xs">Bet</div>
                  <div className="text-yellow-300 font-bold">{(player.currentBet / 1e9).toFixed(2)}</div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Game Info */}
      <div className="mt-4 text-center text-white/70 text-sm">
        Game State: {game.gameState === 0 ? 'Waiting' : 'In Progress'} | 
        Current Turn: Player {game.turnIndex}
      </div>
    </div>
  );
};
```

### Step 2: Verify component renders

```bash
cd app
npm run dev
# Visit http://localhost:3000
```

---

## Task 3: Create `ActionMenu` Component

### Step 1: Create `app/components/ActionMenu.tsx`

```typescript
import React, { useState } from 'react';

interface ActionMenuProps {
  onBet: (amount: number) => Promise<void>;
  onFold: () => Promise<void>;
  onCheckCall: () => Promise<void>;
  disabled?: boolean;
}

export const ActionMenu: React.FC<ActionMenuProps> = ({
  onBet,
  onFold,
  onCheckCall,
  disabled = false
}) => {
  const [betAmount, setBetAmount] = useState('0.1');
  const [loading, setLoading] = useState(false);

  const handleBet = async () => {
    setLoading(true);
    try {
      const lamports = parseFloat(betAmount) * 1e9;
      await onBet(lamports);
    } finally {
      setLoading(false);
    }
  };

  const handleFold = async () => {
    setLoading(true);
    try {
      await onFold();
    } finally {
      setLoading(false);
    }
  };

  const handleCheckCall = async () => {
    setLoading(true);
    try {
      await onCheckCall();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex gap-4 items-center justify-center p-6 bg-gray-800 rounded-xl shadow-xl">
      <div className="flex items-center gap-2">
        <input
          type="number"
          step="0.1"
          min="0.1"
          value={betAmount}
          onChange={(e) => setBetAmount(e.target.value)}
          className="w-24 px-3 py-2 bg-gray-700 text-white rounded-lg border border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
          disabled={disabled || loading}
        />
        <span className="text-gray-400 text-sm">SOL</span>
      </div>

      <button
        onClick={handleBet}
        disabled={disabled || loading}
        className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        Bet
      </button>

      <button
        onClick={handleCheckCall}
        disabled={disabled || loading}
        className="px-6 py-2 bg-green-600 hover:bg-green-700 text-white font-bold rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        Check/Call
      </button>

      <button
        onClick={handleFold}
        disabled={disabled || loading}
        className="px-6 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        Fold
      </button>
    </div>
  );
};
```

---

## Task 4: Update Main Page

### Step 1: Edit `app/app/page.tsx`

```typescript
import { PokerTable } from '../components/PokerTable';

export default function Home() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-green-900 to-gray-900 p-8">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-4xl font-bold text-white text-center mb-8">
          ♠️ On-Chain Poker
        </h1>
        
        {/* TODO: Connect to Track C integration */}
        <PokerTable game={null} loading={false} />
      </div>
    </div>
  );
}
```

---

## Verification

```bash
cd app
npm run dev
```

Visit `http://localhost:3000` - should see poker table UI (empty for now)
