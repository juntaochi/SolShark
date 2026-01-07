"use client";

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Dice5, Hand, CheckCircle2, Coins } from 'lucide-react';

interface ActionMenuProps {
    onBet: (amount: number) => Promise<unknown>;
    onFold: () => Promise<unknown>;
    onCheckCall: () => Promise<unknown>;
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

    const handleAction = async (action: () => Promise<unknown>) => {
        setLoading(true);
        try {
            await action();
        } finally {
            setLoading(false);
        }
    };

    return (
        <motion.div 
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 glass-dark p-2 rounded-2xl flex items-center gap-3 shadow-2xl border border-white/10"
        >
            <div className="flex items-center gap-2 px-4 py-2 border-r border-white/10">
                <Coins className="w-4 h-4 text-emerald-500" />
                <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={betAmount}
                    onChange={(e) => setBetAmount(e.target.value)}
                    className="w-16 bg-transparent text-white font-bold focus:outline-none text-lg"
                    disabled={disabled || loading}
                />
                <span className="text-slate-500 text-xs font-bold uppercase">SOL</span>
            </div>

            <div className="flex gap-2 p-1">
                <ActionButton
                    icon={<Dice5 className="w-5 h-5" />}
                    label="Bet"
                    onClick={() => handleAction(async () => {
                        const lamports = parseFloat(betAmount) * 1e9;
                        await onBet(lamports);
                    })}
                    variant="primary"
                    disabled={disabled || loading}
                />
                <ActionButton
                    icon={<CheckCircle2 className="w-5 h-5" />}
                    label="Check/Call"
                    onClick={() => handleAction(onCheckCall)}
                    variant="success"
                    disabled={disabled || loading}
                />
                <ActionButton
                    icon={<Hand className="w-5 h-5" />}
                    label="Fold"
                    onClick={() => handleAction(onFold)}
                    variant="danger"
                    disabled={disabled || loading}
                />
            </div>
        </motion.div>
    );
};

interface ActionButtonProps {
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
    variant: 'primary' | 'success' | 'danger';
    disabled: boolean;
}

const ActionButton: React.FC<ActionButtonProps> = ({ icon, label, onClick, variant, disabled }) => {
    const variants = {
        primary: "bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/20",
        success: "bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20",
        danger: "bg-rose-600 hover:bg-rose-500 shadow-rose-600/20"
    };

    return (
        <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={onClick}
            disabled={disabled}
            className={`flex items-center gap-2 px-5 py-3 rounded-xl text-white font-bold transition-all shadow-lg disabled:opacity-40 disabled:cursor-not-allowed ${variants[variant]}`}
        >
            {icon}
            <span className="hidden md:inline text-sm">{label}</span>
        </motion.button>
    );
};
