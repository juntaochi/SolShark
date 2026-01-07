"use client";

import React from 'react';
import { motion } from 'framer-motion';
import { MousePointer2, FastForward, Check } from 'lucide-react';

export type PreAction = 'check_fold' | 'check' | 'call_any' | null;

interface PreActionSelectorProps {
    selectedAction: PreAction;
    onSelect: (action: PreAction) => void;
    disabled?: boolean;
}

export const PreActionSelector: React.FC<PreActionSelectorProps> = ({
    selectedAction,
    onSelect,
    disabled = false
}) => {
    const actions = [
        { id: 'check_fold' as PreAction, label: 'Check / Fold', icon: <FastForward className="w-4 h-4" /> },
        { id: 'check' as PreAction, label: 'Check', icon: <Check className="w-4 h-4" /> },
        { id: 'call_any' as PreAction, label: 'Call Any', icon: <MousePointer2 className="w-4 h-4" /> },
    ];

    if (disabled) return null;

    return (
        <motion.div 
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="flex gap-2 p-1 bg-slate-900/60 backdrop-blur-md rounded-2xl border border-white/5 shadow-xl"
        >
            {actions.map((action) => (
                <button
                    key={action.id}
                    onClick={() => onSelect(selectedAction === action.id ? null : action.id)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all font-bold text-xs uppercase tracking-wider ${
                        selectedAction === action.id
                            ? 'bg-emerald-500 text-white shadow-[0_0_20px_rgba(16,185,129,0.3)]'
                            : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
                    }`}
                >
                    {action.icon}
                    {action.label}
                </button>
            ))}
        </motion.div>
    );
};
