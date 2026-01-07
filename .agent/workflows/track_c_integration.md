---
description: Track C - Integration (Connect Wallet to Program)
---

# 🔵 Track C: Integration Workflow

Connect the frontend UI to the Solana program

---

## Task 1: Create `usePokerGame` Hook

### Step 1: Create `app/hooks/usePokerGame.ts`

```typescript
import { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';
import { Program, AnchorProvider, web3 } from '@coral-xyz/anchor';
import idl from '../../target/idl/on_chain_poker.json';

const PROGRAM_ID = new PublicKey('BcwTEajTccNyhBQD1uwyKSMT7611VTZdgGmqs4XVRjNJ');

interface GameState {
  dealer: string;
  pot: number;
  turnIndex: number;
  players: Array<{
    authority: string;
    chips: number;
    status: number;
    currentBet: number;
  }>;
  gameState: number;
}

export function usePokerGame() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [game, setGame] = useState<GameState | null>(null);
  const [loading, setLoading] = useState(false);
  const [gamePda, setGamePda] = useState<PublicKey | null>(null);

  // Initialize program
  const getProgram = () => {
    if (!wallet.publicKey) return null;
    
    const provider = new AnchorProvider(
      connection,
      wallet as any,
      { commitment: 'confirmed' }
    );
    
    return new Program(idl as any, PROGRAM_ID, provider);
  };

  // Derive game PDA
  useEffect(() => {
    if (wallet.publicKey) {
      const [pda] = PublicKey.findProgramAddressSync(
        [Buffer.from('game'), wallet.publicKey.toBuffer()],
        PROGRAM_ID
      );
      setGamePda(pda);
    }
  }, [wallet.publicKey]);

  // Fetch game state
  const fetchGame = async () => {
    if (!gamePda) return;
    
    setLoading(true);
    try {
      const program = getProgram();
      if (!program) return;

      const gameAccount = await program.account.game.fetch(gamePda);
      
      setGame({
        dealer: gameAccount.dealer.toString(),
        pot: gameAccount.pot.toNumber(),
        turnIndex: gameAccount.turnIndex,
        players: gameAccount.players.map((p: any) => ({
          authority: p.authority.toString(),
          chips: p.chips.toNumber(),
          status: p.status,
          currentBet: p.currentBet.toNumber(),
        })),
        gameState: gameAccount.gameState,
      });
    } catch (err) {
      console.log('Game not found or error:', err);
      setGame(null);
    } finally {
      setLoading(false);
    }
  };

  // Initialize game
  const initializeGame = async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) throw new Error('Setup required');

    const serverSeedHash = new Array(32).fill(1); // TODO: Real seed

    await program.methods
      .initialize(serverSeedHash)
      .accounts({
        game: gamePda,
        signer: wallet.publicKey,
        systemProgram: web3.SystemProgram.programId,
      })
      .rpc();

    await fetchGame();
  };

  // Join game
  const joinGame = async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) throw new Error('Setup required');

    await program.methods
      .joinGame('Player')
      .accounts({
        game: gamePda,
        player: wallet.publicKey,
        systemProgram: web3.SystemProgram.programId,
      })
      .rpc();

    await fetchGame();
  };

  // Place bet
  const placeBet = async (amount: number) => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) throw new Error('Setup required');

    await program.methods
      .placeBet(new web3.BN(amount))
      .accounts({
        game: gamePda,
        player: wallet.publicKey,
      })
      .rpc();

    await fetchGame();
  };

  // Fold
  const fold = async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) throw new Error('Setup required');

    await program.methods
      .fold()
      .accounts({
        game: gamePda,
        player: wallet.publicKey,
      })
      .rpc();

    await fetchGame();
  };

  // Check/Call
  const checkCall = async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) throw new Error('Setup required');

    await program.methods
      .checkCall()
      .accounts({
        game: gamePda,
        player: wallet.publicKey,
      })
      .rpc();

    await fetchGame();
  };

  return {
    game,
    loading,
    fetchGame,
    initializeGame,
    joinGame,
    placeBet,
    fold,
    checkCall,
  };
}
```

### Step 2: Install Anchor client library

```bash
cd app
npm install --save @coral-xyz/anchor
```

### Step 3: Copy IDL file

```bash
cp ../target/idl/on_chain_poker.json app/target/idl/
```

---

## Task 2: Wire Up the UI

### Step 1: Update `app/app/page.tsx`

```typescript
'use client';

import { useEffect } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { PokerTable } from '../components/PokerTable';
import { ActionMenu } from '../components/ActionMenu';
import { usePokerGame } from '../hooks/usePokerGame';

export default function Home() {
  const wallet = useWallet();
  const {
    game,
    loading,
    fetchGame,
    initializeGame,
    joinGame,
    placeBet,
    fold,
    checkCall,
  } = usePokerGame();

  // Auto-fetch on wallet connect
  useEffect(() => {
    if (wallet.connected) {
      fetchGame();
    }
  }, [wallet.connected]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-green-900 to-gray-900 p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex justify-between items-center">
          <h1 className="text-4xl font-bold text-white">♠️ On-Chain Poker</h1>
          <WalletMultiButton />
        </div>

        {!wallet.connected ? (
          <div className="text-center text-white text-xl py-20">
            Connect your wallet to play
          </div>
        ) : (
          <>
            {!game ? (
              <div className="text-center space-y-4">
                <p className="text-white">No game found</p>
                <button
                  onClick={initializeGame}
                  className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg"
                >
                  Initialize New Game
                </button>
              </div>
            ) : (
              <>
                <PokerTable game={game} loading={loading} />
                
                <div className="space-y-4">
                  <button
                    onClick={joinGame}
                    className="w-full px-8 py-3 bg-green-600 hover:bg-green-700 text-white font-bold rounded-lg"
                  >
                    Join Game (1 SOL)
                  </button>

                  <ActionMenu
                    onBet={placeBet}
                    onFold={fold}
                    onCheckCall={checkCall}
                    disabled={loading}
                  />
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
```

---

## Task 3: Test End-to-End

### Step 1: Start local validator

```bash
cd /Users/jac/Repos/on-chain-poker
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
solana-test-validator
```

### Step 2: Deploy program (new terminal)

```bash
cd /Users/jac/Repos/on-chain-poker
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
anchor deploy
```

### Step 3: Start frontend (new terminal)

```bash
cd /Users/jac/Repos/on-chain-poker/app
npm run dev
```

### Step 4: Test Flow

1. Visit `http://localhost:3000`
2. Connect wallet (use devnet/localnet)
3. Click "Initialize New Game"
4. Click "Join Game"
5. Place a bet
6. Check/Call or Fold

---

## Verification Checklist

- [ ] Wallet connects successfully
- [ ] Can initialize game
- [ ] Can join game
- [ ] Game state displays correctly
- [ ] Can place bet and see pot update
- [ ] Can fold
- [ ] Can check/call
- [ ] All transactions confirm on-chain
