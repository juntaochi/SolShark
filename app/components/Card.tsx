"use client";

import React from "react";
import { motion } from "framer-motion";

interface CardProps {
  value: number; // 0-51
  revealed?: boolean;
  isCommitted?: boolean; // Card has commitment hash on-chain
  isOwnCard?: boolean; // This card belongs to the current player
}

const SUITS = ["♠", "♥", "♦", "♣"];
const RANKS = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
];

export const Card: React.FC<CardProps> = ({
  value,
  revealed = false,
  isCommitted = false,
  isOwnCard = false,
}) => {
  if (!revealed) {
    const showLock = isCommitted && !isOwnCard;
    const showCheck = isCommitted && isOwnCard;

    return (
      <motion.div
        initial={{ rotateY: 0 }}
        whileHover={{ scale: 1.05, rotateY: 10 }}
        className={`w-14 h-20 md:w-16 md:h-24 bg-gradient-to-br ${
          showCheck
            ? "from-emerald-700 to-emerald-900 border-emerald-500/40"
            : "from-slate-800 to-slate-950 border-white/10"
        } rounded-xl border-2 flex items-center justify-center shadow-2xl relative overflow-hidden group`}
      >
        <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_center,_white_1px,_transparent_1px)] bg-[length:10px_10px]"></div>
        <div className="w-10 h-16 md:w-12 md:h-20 border border-emerald-500/20 rounded-lg flex items-center justify-center bg-emerald-500/5 relative">
          <span className="text-emerald-500/30 text-3xl font-serif group-hover:scale-125 transition-transform duration-500">
            ♠
          </span>

          {showLock && (
            <motion.div
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="absolute top-1 right-1 bg-slate-900/90 rounded-full p-1 border border-amber-500/40"
            >
              <svg
                className="w-3 h-3 text-amber-500"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
                  clipRule="evenodd"
                />
              </svg>
            </motion.div>
          )}

          {showCheck && (
            <motion.div
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="absolute top-1 right-1 bg-emerald-600/90 rounded-full p-1"
            >
              <svg
                className="w-3 h-3 text-white"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                  clipRule="evenodd"
                />
              </svg>
            </motion.div>
          )}
        </div>
      </motion.div>
    );
  }

  const suit = SUITS[Math.floor(value / 13)];
  const rank = RANKS[value % 13];
  const isRed = suit === "♥" || suit === "♦";

  return (
    <motion.div
      initial={{ scale: 0.8, opacity: 0, rotateY: 90 }}
      animate={{ scale: 1, opacity: 1, rotateY: 0 }}
      whileHover={{ y: -10, rotateZ: 2, scale: 1.1 }}
      className={`w-14 h-20 md:w-16 md:h-24 bg-white rounded-xl border-2 border-slate-200 flex flex-col items-center justify-between p-1.5 md:p-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.3)] relative z-20 overflow-hidden ${
        isRed ? "text-rose-600" : "text-slate-900"
      }`}
    >
      {/* Minimalistic Texture Top-Left */}
      <div className="absolute top-0 left-0 w-full h-full opacity-[0.03] pointer-events-none bg-[url('https://www.transparenttextures.com/patterns/paper-fibers.png')]"></div>

      <div className="w-full flex justify-between items-start">
        <span className="font-black text-sm md:text-xl leading-none">
          {rank}
        </span>
        <span className="text-xs md:text-base opacity-70">{suit}</span>
      </div>

      <div className="text-3xl md:text-5xl font-serif drop-shadow-sm">
        {suit}
      </div>

      <div className="w-full flex justify-between items-end rotate-180">
        <span className="font-black text-sm md:text-xl leading-none">
          {rank}
        </span>
        <span className="text-xs md:text-base opacity-70">{suit}</span>
      </div>
    </motion.div>
  );
};
