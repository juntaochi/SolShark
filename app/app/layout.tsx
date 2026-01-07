export const dynamic = 'force-dynamic';
import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import { WalletContextProvider } from "../components/WalletContextProvider";

const outfit = Outfit({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "SolShark | Premium Solana Experience",
  description: "Server-Aided Provably Fair Poker on Solana with high-fidelity UI",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className={`${outfit.className} bg-slate-950 text-slate-50 antialiased`}>
        <WalletContextProvider>
          <nav className="fixed top-0 left-0 right-0 z-40 px-6 py-4 flex justify-between items-center glass-dark border-b border-white/5 mx-4 mt-4 rounded-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-emerald-500 to-indigo-600 rounded-xl flex items-center justify-center shadow-lg transform -rotate-6">
                <span className="text-2xl">♠️</span>
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">
                  SolShark
                </h1>
                <p className="text-[10px] text-emerald-500 font-medium tracking-[0.2em] uppercase opacity-70">
                  Solana Kit Powered
                </p>
              </div>
            </div>
          </nav>
          <main className="pt-28 pb-12 px-4 md:px-8">
            {children}
          </main>
        </WalletContextProvider>
      </body>
    </html>
  );
}
