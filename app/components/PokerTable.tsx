"use client";

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from './Card';
import { Trophy, Users, Info, ExternalLink } from 'lucide-react';

type TokenSymbol = 'SOL' | 'USDT' | '$SHARK';

const TOKEN_DECIMALS: Record<TokenSymbol, number> = {
    SOL: 9,
    USDT: 6,
    '$SHARK': 9
};

const formatChips = (amount: number, token: TokenSymbol) => {
    const decimals = TOKEN_DECIMALS[token];
    const divisor = Math.pow(10, decimals);
    return (amount / divisor).toFixed(decimals);
};

interface Player {
    authority: string;
    chips: number;
    status: number;
    currentBet: number;
    revealedHand: number[];
    handCommitment: number[] | null;
}

interface GameState {
    dealer: string;
    pot: number;
    turnIndex: number;
    communityCards: number[];
    players: Player[];
    gameState: number;
    deckIndex: number;
}

interface PokerTableProps {
    game: GameState | null;
    loading: boolean;
    token: TokenSymbol;
    tableAddress?: string | null;
    tableId?: string | null;
}

export const PokerTable: React.FC<PokerTableProps> = ({ game, loading, token, tableAddress, tableId }) => {
    if (loading) {
        return (
            <div className="flex items-center justify-center h-[600px]">
                <div className="flex flex-col items-center gap-6">
                    <motion.div 
                        animate={{ rotate: 360 }}
                        transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                        className="w-16 h-16 border-4 border-emerald-500 border-t-transparent rounded-full shadow-[0_0_20px_rgba(16,185,129,0.4)]"
                    ></motion.div>
                    <div className="text-emerald-400 text-2xl font-bold tracking-widest animate-pulse">
                        SYNCING WITH SOLANA...
                    </div>
                </div>
            </div>
        );
    }

    if (!game) {
        return (
            <div className="flex items-center justify-center h-[600px]">
                <motion.div 
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    className="text-slate-400 text-xl glass-dark px-12 py-16 rounded-[40px] border border-white/5 text-center flex flex-col items-center gap-4"
                >
                    <Info className="w-12 h-12 text-slate-600 mb-2" />
                    <p className="max-w-xs uppercase tracking-widest font-bold">No active table found</p>
                    <p className="text-sm text-slate-500">Initialize a new game to begin your winning streak.</p>
                </motion.div>
            </div>
        );
    }

    const activePlayerCount = game.players.filter(p => p.status === 1).length;

    return (
        <div className="relative w-full max-w-6xl mx-auto py-20 px-4">
            {/* Room ID Badge */}
            {tableId && (
                <div className="absolute top-8 left-1/2 -translate-x-1/2 z-20">
                    <motion.div 
                        initial={{ y: -20, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        className="bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 px-4 py-1.5 rounded-full backdrop-blur-md shadow-lg flex items-center gap-3"
                    >
                        <span className="text-[10px] font-black uppercase tracking-widest opacity-60">Room ID</span>
                        <span className="font-mono font-black text-sm tracking-widest">{tableId}</span>
                    </motion.div>
                </div>
            )}

            {/* Table Base */}
            <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="relative aspect-[21/10] bg-gradient-to-b from-emerald-800 to-emerald-950 rounded-full border-[12px] border-emerald-950 shadow-[0_40px_100px_rgba(0,0,0,0.8),inset_0_0_80px_rgba(0,0,0,0.6)] flex items-center justify-center overflow-hidden"
            >
                {/* Table Texture/Inner Ring */}
                <div className="absolute inset-0 border-[2px] border-emerald-500/10 rounded-full m-4"></div>
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/felt.png')] opacity-40"></div>
                
                {/* Game Status Overlay */}
                {game.gameState === 0 && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                        <motion.div 
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="bg-emerald-950/90 border border-emerald-500/30 px-10 py-6 rounded-[3rem] shadow-[0_0_50px_rgba(16,185,129,0.2)] flex flex-col items-center gap-3 text-center"
                        >
                            <div className="bg-emerald-500/20 p-3 rounded-full mb-1">
                                <Users className="w-8 h-8 text-emerald-500 animate-pulse" />
                            </div>
                            <h3 className="text-white text-xl font-black uppercase tracking-[0.2em]">Waiting for Players</h3>
                            <div className="flex flex-col gap-1">
                                <p className="text-emerald-400 font-bold text-sm uppercase">Current: {activePlayerCount} / 2 Players Minimum</p>
                                <p className="text-emerald-500/60 text-[10px] font-bold uppercase tracking-widest">Game will start once the host initiates</p>
                            </div>
                        </motion.div>
                    </div>
                )}
                
                {/* Center Area (Community Cards & Pot) */}
                <div className="flex flex-col items-center gap-8 z-10">
                    {/* Pot Display */}
                    <motion.div 
                        layoutId="pot"
                        className="glass-dark border border-amber-500/30 rounded-full px-8 py-3 flex items-center gap-4 shadow-2xl"
                    >
                        <div className="bg-amber-500/20 p-1.5 rounded-full">
                            <Trophy className="w-5 h-5 text-amber-500" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-[10px] text-amber-500/60 font-black uppercase tracking-widest">Total Pot</span>
                            <span className="text-white text-3xl font-black font-mono tracking-tight leading-none italic">
                                {formatChips(game.pot, token)}
                                <span className="text-amber-500 text-sm ml-1 not-italic">{token}</span>
                            </span>
                        </div>
                    </motion.div>

                    {/* Community Cards */}
                    <div className="flex gap-3 min-h-[110px] items-center">
                        <AnimatePresence mode="popLayout">
                            {game.communityCards.length === 0 ? (
                                <motion.div 
                                    key="placeholder"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 0.15 }}
                                    className="flex gap-3"
                                >
                                    {[1, 2, 3, 4, 5].map((i) => (
                                        <div key={i} className="w-14 h-20 md:w-16 md:h-24 border-2 border-dashed border-white/40 rounded-xl" />
                                    ))}
                                </motion.div>
                            ) : (
                                game.communityCards.map((card, idx) => (
                                    <Card key={`card-${idx}`} value={card} revealed={true} />
                                ))
                            )}
                        </AnimatePresence>
                    </div>
                </div>

                {/* Player Positions */}
                {game.players.map((player, idx) => {
                    if (player.status === 0) return null;
                    
                    const positions = [
                        "bottom-[-60px] left-1/2 -translate-x-1/2", // 0: Bottom Center
                        "bottom-[12%] left-[8%]",                  // 1: Bottom Left
                        "top-[12%] left-[8%]",                     // 2: Top Left
                        "top-[-60px] left-1/2 -translate-x-1/2",    // 3: Top Center
                        "top-[12%] right-[8%]",                    // 4: Top Right
                        "bottom-[12%] right-[8%]",                 // 5: Bottom Right
                    ];

                    const isCurrentTurn = game.turnIndex === idx;
                    const hasCards = (player.revealedHand && player.revealedHand[0] !== 255) || player.handCommitment !== null;

                    return (
                        <motion.div
                            key={player.authority}
                            layout
                            className={`absolute ${positions[idx]} z-30`}
                        >
                            <motion.div 
                                animate={isCurrentTurn ? { scale: 1.1, y: -5 } : { scale: 1, y: 0 }}
                                className={`p-4 rounded-[2.5rem] ${isCurrentTurn ? 'glass border-emerald-500/40 neon-glow' : 'glass-dark border-white/5'
                                    } border flex flex-col items-center gap-3 min-w-[160px] shadow-2xl relative`}
                            >
                                {/* Turn Indicator Ring */}
                                {isCurrentTurn && (
                                    <motion.div 
                                        layoutId="turn-ring"
                                        className="absolute -inset-1 border-2 border-emerald-500 rounded-[2.6rem] opacity-50"
                                        animate={{ opacity: [0.3, 0.6, 0.3] }}
                                        transition={{ duration: 1.5, repeat: Infinity }}
                                    ></motion.div>
                                )}
                                
                                {/* Avatar/Player Name */}
                                <div className="flex items-center gap-2">
                                    <div className={`w-8 h-8 rounded-full ${isCurrentTurn ? 'bg-emerald-500' : 'bg-slate-700'} flex items-center justify-center text-xs font-black`}>
                                        {idx + 1}
                                    </div>
                                    <div className="text-white text-[11px] font-bold tracking-widest bg-black/40 px-3 py-1 rounded-full border border-white/10 uppercase">
                                        {player.authority.slice(0, 4)}...{player.authority.slice(-2)}
                                    </div>
                                </div>

                                {/* Player Cards Overlay */}
                                <div className="flex -space-x-8 mb-1 scale-90">
                                    {player.revealedHand && player.revealedHand[0] !== 255 ? (
                                        <>
                                            <Card value={player.revealedHand[0]} revealed={true} />
                                            <Card value={player.revealedHand[1]} revealed={true} />
                                        </>
                                    ) : hasCards ? (
                                        <>
                                            <Card value={0} revealed={false} />
                                            <Card value={0} revealed={false} />
                                        </>
                                    ) : (
                                        <div className="text-slate-500 text-xs font-bold py-4">No cards yet</div>
                                    )}
                                </div>

                                {/* Stack & Bet */}
                                <div className="w-full space-y-1.5">
                                    <div className="flex justify-between items-center bg-black/40 rounded-xl px-3 py-2 border border-white/5">
                                        <span className="text-[9px] text-slate-500 font-black uppercase">Stack</span>
                                        <span className="text-white font-black text-sm">{formatChips(player.chips, token)}</span>
                                    </div>
                                    {player.currentBet > 0 && (
                                        <motion.div 
                                            initial={{ scale: 0.8, opacity: 0 }}
                                            animate={{ scale: 1, opacity: 1 }}
                                            className="flex justify-between items-center bg-amber-500/10 rounded-xl px-3 py-2 border border-amber-500/20"
                                        >
                                            <span className="text-[9px] text-amber-500 font-black uppercase">Active Bet</span>
                                            <span className="text-amber-400 font-black text-sm">{formatChips(player.currentBet, token)}</span>
                                        </motion.div>
                                    )}
                                </div>

                                {player.status === 2 && (
                                    <motion.div 
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        className="absolute inset-0 bg-slate-950/80 backdrop-blur-[2px] rounded-[2.5rem] flex items-center justify-center z-40"
                                    >
                                        <span className="text-rose-500 font-black uppercase tracking-[0.2em] -rotate-12 border-4 border-rose-500 px-4 py-1 rounded-xl shadow-2xl">Folded</span>
                                    </motion.div>
                                )}

                                {player.status === 3 && (
                                    <motion.div 
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        className="absolute inset-0 bg-indigo-950/80 backdrop-blur-[2px] rounded-[2.5rem] flex items-center justify-center z-40"
                                    >
                                        <span className="text-indigo-400 font-black uppercase tracking-[0.2em] border-4 border-indigo-500 px-4 py-1 rounded-xl shadow-2xl">Away</span>
                                    </motion.div>
                                )}

                                {isCurrentTurn && game.gameState > 0 && (
                                    <div className="absolute -top-12 px-3 py-1 bg-emerald-500 text-white text-[10px] font-black rounded-lg shadow-lg uppercase tracking-tighter animate-bounce">
                                        Thinking...
                                    </div>
                                )}
                            </motion.div>
                        </motion.div>
                    );
                })}
            </motion.div>

            {/* Table Footer Info */}
            <div className="mt-20 flex flex-col gap-6 px-10">
                {/* Table Address Display */}
                {tableAddress && (
                    <div className="flex justify-center">
                        <a 
                            href={`https://explorer.solana.com/address/${tableAddress}?cluster=mainnet-beta`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 glass-dark px-6 py-3 rounded-2xl border border-white/5 hover:border-emerald-500/30 transition-all group"
                        >
                            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Table Address</span>
                            <span className="text-emerald-400 font-mono text-xs">
                                {tableAddress.slice(0, 6)}...{tableAddress.slice(-6)}
                            </span>
                            <ExternalLink className="w-3 h-3 text-slate-500 group-hover:text-emerald-400 transition-colors" />
                        </a>
                    </div>
                )}
                
                <div className="flex flex-col md:flex-row justify-between items-center gap-6">
                    <div className="flex items-center gap-8 glass-dark px-8 py-4 rounded-3xl border border-white/5">
                        <div className="flex items-center gap-3">
                            <Users className="w-5 h-5 text-slate-500" />
                            <span className="text-xs text-slate-400 font-bold uppercase tracking-widest">Active Players</span>
                            <span className="text-white font-black text-lg">{game.players.filter(p => p.status !== 0).length}</span>
                        </div>
                        <div className="w-[1px] h-8 bg-white/10"></div>
                        <div className="flex items-center gap-3">
                            <span className="text-xs text-slate-400 font-bold uppercase tracking-widest">Round State</span>
                            <span className="bg-emerald-500/10 text-emerald-400 px-3 py-1 rounded-full text-[10px] font-black border border-emerald-500/20 uppercase tracking-tighter">
                                {game.gameState === 0 ? 'WAITING' : 'IN PROGRESS'}
                            </span>
                        </div>
                    </div>
                    
                    <div className="text-slate-500 text-[10px] font-bold uppercase tracking-[0.3em] opacity-40 hover:opacity-100 transition-opacity">
                        Powered by Solana Kit Architecture | Provably Fair v2.0
                    </div>
                </div>
            </div>
        </div>
    );
};
