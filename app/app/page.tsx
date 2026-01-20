"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { motion, AnimatePresence } from "framer-motion";
import { PokerTable } from "../components/PokerTable";
import { ActionMenu } from "../components/ActionMenu";
import { usePokerGame, isWaiting, isInProgress } from "../hooks/usePokerGame";
import {
  Sparkles,
  Wallet,
  Play,
  RotateCcw,
  Plus,
  Power,
  Coffee,
  LogOut,
  Info,
} from "lucide-react";
import { PreActionSelector, PreAction } from "../components/PreActionSelector";
import { ImBackOverlay } from "../components/ImBackOverlay";

type TokenSymbol = "SOL" | "USDT" | "$SHARK";

const TOKEN_CONFIG: Record<
  TokenSymbol,
  { label: string; decimals: number; buyInOptions: number[]; tagline: string }
> = {
  SOL: {
    label: "SOL",
    decimals: 9,
    buyInOptions: [0.1, 0.25, 0.5],
    tagline: "Fast, liquid, built for sharks",
  },
  USDT: {
    label: "USDT",
    decimals: 6,
    buyInOptions: [5, 10, 25],
    tagline: "Stable stakes for disciplined grinders",
  },
  $SHARK: {
    label: "$SHARK",
    decimals: 9,
    buyInOptions: [500, 1000, 2500],
    tagline: "Go feral with the house token",
  },
};

export default function Home() {
  const wallet = useWallet();
  const {
    game,
    loading,
    error,
    gamePda,
    fetchGame,
    initializeGame,
    joinGame,
    placeBet,
    fold,
    checkCall,
    startGame,
    leaveGame,
    sitOut,
    sitIn,
    closeGame,
    isPlayerInGame,
    isHost,
    activePlayerCount,
    isSittingOut,
    currentPlayerIndex,
    setRoomId,
    tableId,
    getPlayerCards,
    commitClientSeed,
    diagnoseServerSeed,
    clearGameData,
  } = usePokerGame();
  const [selectedToken, setSelectedToken] = useState<TokenSymbol>("SOL");
  const [buyInAmount, setBuyInAmount] = useState(
    TOKEN_CONFIG["SOL"].buyInOptions[0]
  );
  const [preAction, setPreAction] = useState<PreAction>(null);
  const [roomInput, setRoomInput] = useState("");

  const isCurrentTurn =
    game?.turnIndex === currentPlayerIndex && currentPlayerIndex !== -1;

  const needsCommitment =
    game &&
    isPlayerInGame &&
    currentPlayerIndex !== -1 &&
    game.clientSeedCommitments[currentPlayerIndex] === null;

  const handleReady = async () => {
    if (!gamePda || !wallet.publicKey) return;

    try {
      const seedMaterial = new TextEncoder().encode(
        `${wallet.publicKey.toBase58()}:${gamePda.toBase58()}`
      );
      const seedHash = await crypto.subtle.digest(
        "SHA-256",
        seedMaterial as BufferSource
      );
      const seedBytes = new Uint8Array(seedHash);

      await commitClientSeed(seedBytes);
    } catch (err) {
      console.error("Failed to commit seed:", err);
    }
  };

  // Handle Auto Pre-actions
  useEffect(() => {
    if (isCurrentTurn && preAction && !loading) {
      const executePreAction = async () => {
        const action = preAction;
        setPreAction(null); // Clear first to avoid loops

        try {
          if (action === "check_fold" || action === "check") {
            // In many poker engines, check/fold automatically checks if possible, otherwise folds
            // Here we'll try checkCall if it's a "check" action, or fold if forced
            await checkCall();
          } else if (action === "call_any") {
            await checkCall();
          }
        } catch (err) {
          console.log("Pre-action failed, falling back to manual", err);
          if (action === "check_fold") {
            fold().catch(console.error);
          }
        }
      };
      executePreAction();
    }
  }, [isCurrentTurn, preAction, loading, checkCall, fold]);

  useEffect(() => {
    if (wallet.connected) {
      fetchGame();
    }
  }, [wallet.connected, fetchGame]);

  useEffect(() => {
    // Reset buy-in to the first option when currency changes
    setBuyInAmount(TOKEN_CONFIG[selectedToken].buyInOptions[0]);
  }, [selectedToken]);

  return (
    <div className="relative min-h-[calc(100vh-120px)] flex flex-col">
      {/* Ambient Background Elements */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10">
        <div className="absolute top-[20%] left-[10%] w-64 h-64 bg-emerald-500/10 blur-[120px] rounded-full animate-pulse"></div>
        <div
          className="absolute bottom-[20%] right-[10%] w-96 h-96 bg-indigo-500/10 blur-[150px] rounded-full animate-pulse"
          style={{ animationDelay: "2s" }}
        ></div>
      </div>

      <AnimatePresence mode="wait">
        {error && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="bg-rose-500/10 border border-rose-500/20 text-rose-400 px-6 py-4 rounded-2xl mb-8 flex flex-col items-center justify-center gap-3 backdrop-blur-md"
          >
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 bg-rose-500 rounded-full animate-ping"></span>
              <span className="font-bold text-sm tracking-wide uppercase">
                {error}
              </span>
            </div>
            {error.includes("outdated") && (
              <div className="flex gap-4 mt-2">
                <button
                  onClick={() =>
                    joinGame(buyInAmount, {
                      decimals: TOKEN_CONFIG[selectedToken].decimals,
                      tokenMint:
                        selectedToken === "SOL"
                          ? "So11111111111111111111111111111111111111112"
                          : undefined,
                    })
                  }
                  className="px-6 py-2 bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors shadow-lg"
                >
                  Repair Table (Join & Upgrade)
                </button>
                <button
                  onClick={closeGame}
                  className="px-6 py-2 bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors shadow-lg flex items-center gap-2"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Table (Close & Re-init)
                </button>
              </div>
            )}
            {(error.includes("seed") ||
              error.includes("Seed") ||
              error.includes("hash")) &&
              isHost && (
                <div className="flex gap-4 mt-2">
                  <button
                    onClick={async () => {
                      const diagnosis = await diagnoseServerSeed();
                      if (diagnosis) {
                        console.log("Server Seed Diagnosis:", diagnosis);
                        alert(
                          `Status: ${diagnosis.status}\n` +
                            `Message: ${diagnosis.message}\n\n` +
                            (diagnosis.storedSeedPreview
                              ? `Stored Seed: ${diagnosis.storedSeedPreview}\n`
                              : "") +
                            (diagnosis.computedHash
                              ? `Computed Hash: ${diagnosis.computedHash.slice(
                                  0,
                                  16
                                )}...\n`
                              : "") +
                            (diagnosis.onChainHash
                              ? `On-Chain Hash: ${diagnosis.onChainHash.slice(
                                  0,
                                  16
                                )}...\n`
                              : "")
                        );
                      }
                    }}
                    className="px-6 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors shadow-lg flex items-center gap-2"
                  >
                    <Info className="w-3 h-3" />
                    Diagnose Seed
                  </button>
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "This will clear the server seed from localStorage. You'll need to close and recreate the game. Continue?"
                        )
                      ) {
                        clearGameData();
                      }
                    }}
                    className="px-6 py-2 bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors shadow-lg flex items-center gap-2"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Clear Game Data
                  </button>
                </div>
              )}
          </motion.div>
        )}
      </AnimatePresence>

      {!wallet.connected ? (
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex-1 flex flex-col items-center justify-center py-20 text-center"
        >
          <div className="relative mb-12">
            <motion.div
              animate={{ scale: [1, 1.05, 1], rotate: [0, 5, -5, 0] }}
              transition={{ duration: 6, repeat: Infinity }}
              className="w-32 h-32 bg-gradient-to-br from-emerald-500/20 to-indigo-600/20 rounded-[40px] flex items-center justify-center border border-white/10 shadow-2xl backdrop-blur-3xl"
            >
              <Sparkles className="w-16 h-16 text-emerald-500" />
            </motion.div>
            <div className="absolute -top-4 -right-4 w-12 h-12 bg-amber-500/20 rounded-full blur-xl animate-pulse"></div>
          </div>

          <h2 className="text-5xl md:text-7xl font-black mb-6 tracking-tight">
            SOL
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-emerald-400 to-indigo-400">
              SHARK
            </span>
          </h2>
          <p className="text-slate-400 text-lg md:text-xl max-w-2xl mx-auto mb-10 font-medium leading-relaxed">
            The ultimate provably fair, high-stakes poker table built on Solana.
            Don&apos;t just play—dominate the deep.
          </p>

          <div className="flex flex-col items-center gap-4">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-black uppercase tracking-[0.3em] mb-2">
              <Wallet className="w-3 h-3" /> Connect a Devnet Wallet
            </div>
            <div className="h-10"></div>{" "}
            {/* Spacer for fixed wallet button in navbar */}
          </div>
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="space-y-12"
        >
          {/* Game Table Section */}
          <div className="relative group">
            <PokerTable
              game={game}
              loading={loading}
              token={selectedToken}
              tableAddress={gamePda?.toBase58()}
              tableId={tableId}
              currentPlayerAddress={wallet.publicKey?.toBase58()}
              getPlayerCards={getPlayerCards}
            />
          </div>

          {/* Dynamic Controls */}
          <AnimatePresence mode="wait">
            {!game ? (
              <motion.div
                key="init"
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -20, opacity: 0 }}
                className="flex flex-col items-center gap-6"
              >
                {/* Join Existing Table Section */}
                <div className="flex flex-col items-center gap-3 mb-4">
                  <p className="text-slate-500 text-xs font-bold uppercase tracking-widest">
                    Join an Existing Table
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={roomInput}
                      onChange={(e) => setRoomInput(e.target.value)}
                      placeholder="Enter Room ID or address..."
                      className="px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white text-sm placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 w-72"
                    />
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={async () => {
                        if (roomInput) {
                          const pda = setRoomId(roomInput);
                          if (pda) await fetchGame(pda);
                        }
                      }}
                      disabled={!roomInput || loading}
                      className="px-6 py-3 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-bold rounded-xl shadow-lg transition-all text-sm disabled:opacity-40"
                    >
                      Join
                    </motion.button>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-slate-500 text-xs font-bold uppercase tracking-widest">
                  <div className="w-16 h-px bg-slate-700"></div>
                  OR
                  <div className="w-16 h-px bg-slate-700"></div>
                </div>

                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={initializeGame}
                  disabled={loading}
                  className="group relative px-12 py-5 bg-gradient-to-r from-emerald-600 to-indigo-600 rounded-2xl text-white font-black text-xl shadow-[0_20px_40px_rgba(16,185,129,0.3)] transition-all hover:shadow-[0_20px_60px_rgba(16,185,129,0.5)] disabled:opacity-50 flex items-center gap-4"
                >
                  <Play className="w-6 h-6 fill-current" />
                  {loading ? "OPENING TABLE..." : "CREATE NEW POKER TABLE"}
                  <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 rounded-2xl transition-opacity"></div>
                </motion.button>
                <p className="text-slate-500 text-xs font-bold uppercase tracking-widest">
                  Devnet Credits Required
                </p>
              </motion.div>
            ) : (
              <motion.div
                key="actions"
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                className="space-y-8 pb-32"
              >
                {/* Primary Game Controls */}
                <div className="flex flex-wrap justify-center items-center gap-4">
                  {/* Currency Selector */}
                  {!isPlayerInGame && (
                    <div className="flex items-center gap-3 bg-white/5 px-4 py-2 rounded-xl border border-white/5">
                      <span className="text-slate-400 text-xs font-bold uppercase tracking-wider">
                        Currency
                      </span>
                      <select
                        value={selectedToken}
                        onChange={(e) =>
                          setSelectedToken(e.target.value as TokenSymbol)
                        }
                        className="bg-black/40 text-white text-sm font-bold rounded-lg px-3 py-1 border border-white/10 focus:outline-none"
                      >
                        {Object.keys(TOKEN_CONFIG).map((token) => (
                          <option key={token} value={token}>
                            {TOKEN_CONFIG[token as TokenSymbol].label}
                          </option>
                        ))}
                      </select>
                      <span className="text-[10px] text-slate-500 uppercase tracking-widest">
                        {TOKEN_CONFIG[selectedToken].tagline}
                      </span>
                    </div>
                  )}
                  {/* Join Button */}
                  {!isPlayerInGame && (
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() =>
                        joinGame(buyInAmount, {
                          decimals: TOKEN_CONFIG[selectedToken].decimals,
                          tokenMint:
                            selectedToken === "SOL"
                              ? "So11111111111111111111111111111111111111112"
                              : undefined,
                        })
                      }
                      disabled={loading}
                      className="px-8 py-3 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-black rounded-xl shadow-[0_10px_20px_rgba(16,185,129,0.2)] transition-all text-sm flex items-center gap-3 disabled:opacity-40"
                    >
                      <Plus className="w-5 h-5" />
                      JOIN TABLE ({buyInAmount} {selectedToken})
                    </motion.button>
                  )}

                  {/* Ready Button (for players who need to commit seed) */}
                  {needsCommitment && (
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={handleReady}
                      disabled={loading}
                      className="px-8 py-3 bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white font-black rounded-xl shadow-[0_10px_20px_rgba(245,158,11,0.3)] transition-all text-sm flex items-center gap-3 disabled:opacity-40 animate-pulse"
                    >
                      <Power className="w-5 h-5" />
                      I&apos;M READY!
                    </motion.button>
                  )}

                  {/* Start Game Button (Host Only) */}
                  {isHost && isWaiting(game.street) && (
                    <div className="flex flex-col gap-2">
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={startGame}
                        disabled={
                          loading ||
                          activePlayerCount < 2 ||
                          game.players.some(
                            (p, i) =>
                              p.status === 1 &&
                              game.clientSeedCommitments[i] === null
                          )
                        }
                        className="px-8 py-3 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-black rounded-xl shadow-[0_10px_20px_rgba(79,70,229,0.2)] transition-all text-sm flex items-center gap-3 disabled:opacity-40"
                      >
                        <Power className="w-5 h-5" />
                        {activePlayerCount < 2
                          ? "NEED 2+ PLAYERS"
                          : game.players.some(
                              (p, i) =>
                                p.status === 1 &&
                                game.clientSeedCommitments[i] === null
                            )
                          ? "WAITING FOR COMMITMENTS..."
                          : "START GAME"}
                      </motion.button>
                      {game.players.some(
                        (p, i) =>
                          p.status === 1 &&
                          game.clientSeedCommitments[i] === null
                      ) && (
                        <div className="flex flex-col gap-1">
                          <p className="text-[10px] text-amber-500 font-bold uppercase tracking-widest text-center animate-pulse">
                            All players must be ready
                          </p>
                          <div className="flex gap-2 justify-center flex-wrap">
                            {game.players.map((p, i) => {
                              if (p.status !== 1) return null;
                              const hasCommitted =
                                game.clientSeedCommitments[i] !== null;
                              return (
                                <div
                                  key={i}
                                  className={`text-[9px] px-2 py-1 rounded ${
                                    hasCommitted
                                      ? "bg-emerald-500/20 text-emerald-400"
                                      : "bg-amber-500/20 text-amber-400"
                                  }`}
                                >
                                  Seat {i + 1}: {hasCommitted ? "✓" : "⏳"}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Sit Out / Sit In Button */}
                  {isPlayerInGame && (
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={isSittingOut ? sitIn : sitOut}
                      disabled={loading}
                      className={`px-8 py-3 ${
                        isSittingOut
                          ? "bg-amber-500/10 text-amber-500"
                          : "bg-white/5 text-slate-400"
                      } hover:bg-white/10 font-bold rounded-xl border border-white/5 transition-all text-sm flex items-center gap-3 disabled:opacity-40`}
                    >
                      <Coffee className="w-5 h-5" />
                      {isSittingOut ? "I'M BACK" : "SIT OUT"}
                    </motion.button>
                  )}

                  {/* Leave Table Button (Only if NOT in game but game is loaded) */}
                  {!isPlayerInGame && (
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => {
                        setRoomId("");
                        // Reset local state if needed
                        setRoomInput("");
                      }}
                      className="px-8 py-3 bg-slate-800/40 hover:bg-slate-700/60 text-slate-300 font-bold rounded-xl border border-white/10 transition-all text-sm flex items-center gap-3"
                    >
                      <LogOut className="w-5 h-5" />
                      LEAVE TABLE
                    </motion.button>
                  )}

                  {/* Cashout Button (Seated players only) */}
                  {isPlayerInGame && (
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={async () => {
                        try {
                          await leaveGame();
                          // Note: We no longer auto-redirect to lobby
                          // Player stays as spectator until they click "Leave Table"
                        } catch (err) {
                          console.error("Cashout failed:", err);
                        }
                      }}
                      disabled={loading}
                      className="px-8 py-3 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 font-bold rounded-xl border border-rose-500/20 transition-all text-sm flex items-center gap-3 disabled:opacity-40"
                    >
                      <LogOut className="w-5 h-5" />
                      CASHOUT
                    </motion.button>
                  )}

                  {/* Buy-in Selection */}
                  {!isPlayerInGame && (
                    <div className="flex items-center gap-4 bg-white/5 px-6 py-2 rounded-xl border border-white/5">
                      <span className="text-slate-400 text-xs font-bold uppercase tracking-wider">
                        Buy-in
                      </span>
                      <div className="flex gap-2">
                        {TOKEN_CONFIG[selectedToken].buyInOptions.map(
                          (amount) => (
                            <button
                              key={amount}
                              onClick={() => setBuyInAmount(amount)}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                                buyInAmount === amount
                                  ? "bg-emerald-500 text-white shadow-[0_0_15px_rgba(16,185,129,0.4)]"
                                  : "bg-white/5 text-slate-400 hover:bg-white/10"
                              }`}
                            >
                              {amount}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => fetchGame()}
                    disabled={loading}
                    className="p-3 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white rounded-xl border border-white/5 transition-all"
                    title="Sync State"
                  >
                    <RotateCcw
                      className={`w-5 h-5 ${loading ? "animate-spin" : ""}`}
                    />
                  </motion.button>
                </div>

                {isPlayerInGame &&
                  !isCurrentTurn &&
                  isInProgress(game.street) && (
                    <div className="flex justify-center">
                      <PreActionSelector
                        selectedAction={preAction}
                        onSelect={setPreAction}
                        disabled={loading}
                      />
                    </div>
                  )}

                <ActionMenu
                  onBet={placeBet}
                  onFold={fold}
                  onCheckCall={checkCall}
                  disabled={loading || isWaiting(game.street) || !isCurrentTurn}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}

      <ImBackOverlay visible={isSittingOut} onBack={sitIn} />

      {/* Premium Footer */}
      <footer className="mt-auto pt-20 pb-8 text-center space-y-4">
        <div className="flex justify-center items-center gap-6 text-slate-600">
          <span className="w-12 h-[1px] bg-slate-800"></span>
          <div className="flex gap-4">
            <div className="w-2 h-2 bg-slate-800 rounded-full"></div>
            <div className="w-2 h-2 bg-slate-800 rounded-full"></div>
            <div className="w-2 h-2 bg-slate-800 rounded-full"></div>
          </div>
          <span className="w-12 h-[1px] bg-slate-800"></span>
        </div>
        <p className="text-[10px] text-slate-500 font-black uppercase tracking-[0.4em]">
          Provably Fair • Decentralized • High Stakes
        </p>
      </footer>
    </div>
  );
}
