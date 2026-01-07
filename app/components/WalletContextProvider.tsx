"use client";

import { useMemo, createContext, useContext } from "react";
import {
    ConnectionProvider,
    WalletProvider,
} from "@solana/wallet-adapter-react";
import {
    WalletModalProvider,
    WalletMultiButton,
} from "@solana/wallet-adapter-react-ui";
import { useEffect, useState } from "react";
import { createSolanaRpc, Rpc, SolanaRpcApi } from "@solana/kit";
import { Connection } from "@solana/web3.js";
import {
    PhantomWalletAdapter,
} from "@solana/wallet-adapter-wallets";

// Default styles that can be overridden by your app
import "@solana/wallet-adapter-react-ui/styles.css";

interface SolanaRpcContextState {
    rpc: Rpc<SolanaRpcApi>;
    connection: Connection | null;
}

const SolanaRpcContext = createContext<SolanaRpcContextState | null>(null);

export const useSolanaRpc = () => {
    const context = useContext(SolanaRpcContext);
    if (!context) {
        throw new Error("useSolanaRpc must be used within a SolanaRpcProvider");
    }
    return context;
};

export const WalletContextProvider = ({
    children,
}: {
    children: React.ReactNode;
}) => {
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    const endpoint = useMemo(() => process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.mainnet-beta.solana.com", []);
    const wsEndpoint = useMemo(() => {
        // 1. Explicit environment override
        if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL;

        // 2. Local development fallback (Surfpool default)
        if (typeof window !== 'undefined' && 
            (window.location.hostname === 'localhost' || 
             window.location.hostname === '127.0.0.1' ||
             window.location.hostname.endsWith('.ngrok-free.dev') ||
             window.location.hostname.endsWith('.ngrok.io'))) {
            return "ws://127.0.0.1:8900";
        }

        // 3. Known public RPC fallbacks (avoiding auto-discovery which often guesses wrong)
        if (endpoint.includes('api.mainnet-beta.solana.com')) return "wss://api.mainnet-beta.solana.com";
        if (endpoint.includes('api.devnet.solana.com')) return "wss://api.devnet.solana.com";

        // 4. Fallback to undefined (standard auto-discovery)
        return undefined;
    }, [endpoint]);

    const rpc = useMemo(() => createSolanaRpc(endpoint, {
        headers: { 'ngrok-skip-browser-warning': 'true' }
    }), [endpoint]);
    
    const connection = useMemo(() => new Connection(endpoint, {
        commitment: 'confirmed',
        disableRetryOnRateLimit: false,
        wsEndpoint: wsEndpoint || undefined,
        httpHeaders: { 'ngrok-skip-browser-warning': 'true' }
    }), [endpoint, wsEndpoint]);

    // Only include Phantom to avoid Solflare's auto-registered MetaMask wallet causing duplicate key errors
    const wallets = useMemo(
        () => [
            new PhantomWalletAdapter(),
        ],
        []
    );

    const onError = (error: Error) => {
        console.error('Wallet Error:', error);
    };

    return (
        <SolanaRpcContext.Provider value={{ rpc, connection }}>
            <ConnectionProvider endpoint={endpoint} config={{ wsEndpoint: wsEndpoint || undefined }}>
                <WalletProvider wallets={wallets} autoConnect onError={onError}>
                    <WalletModalProvider>
                        <div className="flex flex-col min-h-screen">
                            {children}
                            {mounted && (
                                <div className="fixed top-4 right-4 z-50">
                                    <WalletMultiButton />
                                </div>
                            )}
                        </div>
                    </WalletModalProvider>
                </WalletProvider>
            </ConnectionProvider>
        </SolanaRpcContext.Provider>
    );
};
