"use client";

import React from 'react';
import { motion } from 'framer-motion';
import { Coffee, Play } from 'lucide-react';

interface ImBackOverlayProps {
    onBack: () => Promise<void>;
    visible: boolean;
}

export const ImBackOverlay: React.FC<ImBackOverlayProps> = ({
    onBack,
    visible
}) => {
    if (!visible) return null;

    return (
        <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-[100] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-6"
        >
            <motion.div 
                initial={{ scale: 0.9, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                className="max-w-md w-full glass border border-white/10 rounded-[3rem] p-12 flex flex-col items-center text-center gap-8 shadow-[0_0_100px_rgba(0,0,0,0.5)]"
            >
                <div className="relative">
                    <div className="w-24 h-24 bg-amber-500/10 rounded-full flex items-center justify-center border border-amber-500/20">
                        <Coffee className="w-10 h-10 text-amber-500" />
                    </div>
                </div>

                <div className="space-y-2">
                    <h2 className="text-3xl font-black text-white uppercase tracking-tighter">You are sitting out</h2>
                    <p className="text-slate-400 font-medium">Take your time, but your seat is waiting for you at the table.</p>
                </div>

                <motion.button
                    whileHover={{ scale: 1.05, boxShadow: "0 20px 40px rgba(16,185,129,0.3)" }}
                    whileTap={{ scale: 0.95 }}
                    onClick={onBack}
                    className="w-full py-4 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-2xl flex items-center justify-center gap-3 transition-all shadow-xl"
                >
                    <Play className="w-5 h-5 fill-current" />
                    I&apos;M BACK / SIT IN
                </motion.button>
            </motion.div>
        </motion.div>
    );
};
