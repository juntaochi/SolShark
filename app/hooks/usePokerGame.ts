"use client";

import { useEffect, useState, useCallback } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import {
  PublicKey,
  SystemProgram,
  AccountMeta,
  Transaction,
  BlockhashWithExpiryBlockHeight,
  TransactionInstruction,
  Keypair,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountInstruction,
  createSyncNativeInstruction,
  NATIVE_MINT,
  getAssociatedTokenAddress,
} from "@solana/spl-token";
import { Program, AnchorProvider, BN } from "@coral-xyz/anchor";
const TOKEN_PROGRAM_ADDRESS = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const ASSOCIATED_TOKEN_PROGRAM_ADDRESS =
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
import { address, Address } from "@solana/kit";
import { fromLegacyPublicKey } from "@solana/compat";
import idl from "../target/idl/on_chain_poker.json";
import { useSolanaRpc } from "../components/WalletContextProvider";

const PROGRAM_ID_STR = "K9CWF1m5J677Eu2DtJHpGL8yc8jvpoqwQXga53qH4hj";
const PROGRAM_ID = new PublicKey(PROGRAM_ID_STR);
const PROGRAM_ADDRESS = address(PROGRAM_ID_STR);
const TOKEN_PROGRAM_ID = new PublicKey(TOKEN_PROGRAM_ADDRESS);
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS
);
const SEED_STORAGE_KEY = "solshark:client-seed";
const SEED_BOOK_STORAGE_KEY = "solshark:client-seed-book";
const SERVER_SEED_STORAGE_PREFIX = "solshark:server-seed:";
const ACTIVE_TABLE_STORAGE_PREFIX = "solshark:active-table:";
const SESSION_KEY_STORAGE_KEY = "solshark:session-key";

const hexToBytes = (hex: string): Uint8Array => {
  const clean = hex.trim();
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }
  return bytes;
};

const bytesToHex = (bytes: Uint8Array | number[]): string =>
  Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

const randomSeed = () => {
  const seed = new Uint8Array(32);
  crypto.getRandomValues(seed);
  return seed;
};

const generateRoomId = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // No I, O, 0, 1 for clarity
  let result = "";
  const random = new Uint8Array(8);
  crypto.getRandomValues(random);
  for (let i = 0; i < 8; i++) {
    result += chars[random[i] % chars.length];
    if (i === 3) result += "-";
  }
  return result;
};

const sha256Bytes = async (input: Uint8Array) => {
  // Cast to any to bypass the SharedArrayBuffer restricted BufferSource type in some environments
  const hash = await crypto.subtle.digest("SHA-256", input as any);
  return new Uint8Array(hash);
};

const toPublicKey = (value?: string | null) => {
  try {
    return value ? new PublicKey(value) : null;
  } catch (err) {
    console.warn("Invalid pubkey provided:", value);
    return null;
  }
};

const SHARK_MINT = toPublicKey(process.env.NEXT_PUBLIC_SHARK_MINT ?? null);
const SHARK_RELAYER = toPublicKey(
  process.env.NEXT_PUBLIC_SHARK_RELAYER ?? null
);

interface TokenPaymentConfig {
  tokenMint?: PublicKey | string;
  decimals?: number;
  amountIsRaw?: boolean;
  feePayer?: PublicKey | string;
}

type SendResult =
  | { type: "submitted"; signature: string }
  | {
      type: "relayer";
      transaction: Transaction;
      latestBlockhash: BlockhashWithExpiryBlockHeight;
    };

export interface PlayerState {
  authority: string;
  chips: number;
  status: number; // 0=Empty, 1=Active, 2=Folded, 3=SittingOut
  currentBet: number;
  handCommitment: number[] | null;
  revealedHand: number[]; // [card1, card2] - 255 means no card
}

export interface GameState {
  dealer: string;
  pot: number;
  turnIndex: number;
  communityCards: number[];
  deck: number[];
  players: PlayerState[];
  gameState: number; // 0=Waiting, 1=PreFlop, 2=Flop, 3=Turn, 4=River
  deckIndex: number;
  revealedSeed: number[] | null;
  clientSeedCommitments: (number[] | null)[];
  serverSeedHash: number[];
}

export function usePokerGame() {
  const { connection, rpc } = useSolanaRpc();
  const wallet = useWallet();
  const { publicKey, connected, signTransaction } = wallet;
  const [game, setGame] = useState<GameState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gamePda, setGamePda] = useState<PublicKey | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const [clientSeedHex, setClientSeedHex] = useState<string | null>(null);
  const [clientSeedBook, setClientSeedBook] = useState<Record<string, string>>(
    {}
  );
  const [serverSeedHex, setServerSeedHex] = useState<string | null>(null);
  const [sessionKeypair, setSessionKeypair] = useState<Keypair | null>(null);

  const findAssociatedTokenAddress = useCallback(
    (mint: PublicKey, owner: PublicKey) => {
      const [ata] = PublicKey.findProgramAddressSync(
        [owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()],
        ASSOCIATED_TOKEN_PROGRAM_ID
      );
      return ata;
    },
    []
  );

  const findVaultAddress = useCallback((game: PublicKey, mint: PublicKey) => {
    const [vault] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), game.toBuffer(), mint.toBuffer()],
      PROGRAM_ID
    );
    return vault;
  }, []);

  const findVaultAuthority = useCallback((game: PublicKey) => {
    const [auth] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), game.toBuffer()],
      PROGRAM_ID
    );
    return auth;
  }, []);

  const resolveMint = useCallback((tokenMint?: PublicKey | string | null) => {
    if (!tokenMint) return null;
    try {
      return typeof tokenMint === "string"
        ? new PublicKey(tokenMint)
        : tokenMint;
    } catch (err) {
      console.warn("Invalid token mint provided:", tokenMint);
      return null;
    }
  }, []);

  const buildTokenAccounts = useCallback(
    (mint: PublicKey): any => {
      if (!wallet.publicKey || !gamePda) {
        throw new Error("Wallet not connected");
      }
      const playerAta = findAssociatedTokenAddress(mint, wallet.publicKey);
      const vault = findVaultAddress(gamePda, mint);
      const vaultAuthority = findVaultAuthority(gamePda);
      return {
        mint,
        playerTokenAccount: playerAta,
        vault,
        vaultAuthority,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      };
    },
    [
      findAssociatedTokenAddress,
      findVaultAddress,
      findVaultAuthority,
      gamePda,
      wallet.publicKey,
    ]
  );

  const sendWithOptionalFeePayer = useCallback(
    async (
      methodBuilder: any,
      feePayer: PublicKey | null
    ): Promise<SendResult> => {
      if (!connection || !wallet.publicKey || !wallet.signTransaction) {
        throw new Error("Wallet not connected");
      }
      const tx = await methodBuilder.transaction();
      const latestBlockhash = await connection.getLatestBlockhash("finalized");
      tx.recentBlockhash = latestBlockhash.blockhash;
      tx.lastValidBlockHeight = latestBlockhash.lastValidBlockHeight;
      tx.feePayer = feePayer ?? wallet.publicKey;

      const signedTx = await wallet.signTransaction(tx);
      if (tx.feePayer.equals(wallet.publicKey)) {
        const signature = await connection.sendRawTransaction(
          signedTx.serialize(),
          {
            skipPreflight: true,
            maxRetries: 5,
          }
        );

        // Use longer timeout for ngrok/high-latency connections
        const confirmPromise = connection.confirmTransaction(
          { signature, ...latestBlockhash },
          "confirmed"
        );

        // Race between confirmation and 90 second timeout
        await Promise.race([
          confirmPromise,
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Custom 90s timeout")), 90000)
          ),
        ]).catch(async (err) => {
          // On timeout, check if tx actually succeeded
          console.log("Confirmation timeout, checking tx status...");
          const status = await connection.getSignatureStatus(signature);
          if (
            status.value?.confirmationStatus === "confirmed" ||
            status.value?.confirmationStatus === "finalized"
          ) {
            console.log("Transaction confirmed despite timeout");
            return;
          }
          throw err;
        });

        return { type: "submitted", signature };
      }

      // Gasless / relayed: return partially signed transaction so a relayer can pay fees.
      return { type: "relayer", transaction: signedTx, latestBlockhash };
    },
    [connection, wallet]
  );

  const getProgram = useCallback(() => {
    if (
      !wallet.publicKey ||
      !wallet.signTransaction ||
      !wallet.signAllTransactions ||
      !connection
    ) {
      return null;
    }
    const provider = new AnchorProvider(connection, wallet as any, {
      commitment: "confirmed",
      skipPreflight: true,
      preflightCommitment: "confirmed",
    });
    // Set custom confirmation timeout to 60s (from default 30s) to handle high-latency ngrok connections
    (provider as any).opts.timeout = 60000;
    if (!idl) {
      console.error("IDL is missing!");
      return null;
    }
    const prog = new Program(idl as any, provider);
    // Verify important methods exist
    if (
      !prog.methods.leaveGame &&
      (idl as any).instructions.some((i: any) => i.name === "leave_game")
    ) {
      console.warn(
        "leaveGame not found on program.methods despite being in IDL. Available:",
        Object.keys(prog.methods)
      );
    }
    console.log("Program Methods Available:", Object.keys(prog.methods));
    return prog;
  }, [connection, wallet]);

  useEffect(() => {
    if (wallet.publicKey) {
      const storageKey = `${ACTIVE_TABLE_STORAGE_PREFIX}${wallet.publicKey.toBase58()}`;
      const stored = localStorage.getItem(storageKey);

      if (stored === "lobby") {
        setGamePda(null);
        setTableId(null);
        setGame(null);
        return;
      }

      if (stored) {
        // Check if it's a Room ID (formatted like XXXX-XXXX) or a full pubkey
        if (stored.length === 9 && stored.includes("-")) {
          const [pda] = PublicKey.findProgramAddressSync(
            [Buffer.from("game"), Buffer.from(stored)],
            PROGRAM_ID
          );
          setGamePda(pda);
          setTableId(stored);
        } else {
          try {
            setGamePda(new PublicKey(stored));
          } catch (err) {
            console.warn("Invalid stored PDA:", stored);
          }
        }
      }
    }
  }, [wallet.publicKey]);

  // Function to set a custom Room ID or address for joining specific games
  const setRoomId = useCallback(
    (roomIdOrAddress: string) => {
      if (!wallet.publicKey) return;
      const storageKey = `${ACTIVE_TABLE_STORAGE_PREFIX}${wallet.publicKey.toBase58()}`;

      if (!roomIdOrAddress) {
        setGamePda(null);
        setTableId(null);
        setGame(null);
        localStorage.setItem(storageKey, "lobby");
        return null;
      }

      try {
        // Case 1: Room ID (e.g. ABCD-1234)
        if (roomIdOrAddress.length === 9 && roomIdOrAddress.includes("-")) {
          const [pda] = PublicKey.findProgramAddressSync(
            [Buffer.from("game"), Buffer.from(roomIdOrAddress)],
            PROGRAM_ID
          );
          setGamePda(pda);
          setTableId(roomIdOrAddress);
          localStorage.setItem(storageKey, roomIdOrAddress);
          return pda;
        }

        // Case 2: Direct PDA address
        const pda = new PublicKey(roomIdOrAddress);
        setGamePda(pda);
        setTableId(null); // Unknown table ID if joined by address
        localStorage.setItem(storageKey, pda.toBase58());
        return pda;
      } catch (err) {
        console.error("Invalid Room ID or address:", err);
        return null;
      }
    },
    [wallet.publicKey]
  );

  const serverSeedStorageKey = gamePda
    ? `${SERVER_SEED_STORAGE_PREFIX}${gamePda.toBase58()}`
    : null;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const storedSeed = localStorage.getItem(SEED_STORAGE_KEY);
    const storedBook = localStorage.getItem(SEED_BOOK_STORAGE_KEY);
    if (storedSeed) setClientSeedHex(storedSeed);
    if (storedBook) {
      try {
        setClientSeedBook(JSON.parse(storedBook));
      } catch (err) {
        console.warn("Failed to parse seed book", err);
      }
    }

    const storedSessionKey = localStorage.getItem(SESSION_KEY_STORAGE_KEY);
    if (storedSessionKey) {
      try {
        const keypair = Keypair.fromSecretKey(
          Uint8Array.from(JSON.parse(storedSessionKey))
        );
        setSessionKeypair(keypair);
        console.log("Loaded Session Key:", keypair.publicKey.toBase58());
      } catch (err) {
        console.warn("Failed to load session key", err);
      }
    } else {
      const keypair = Keypair.generate();
      setSessionKeypair(keypair);
      localStorage.setItem(
        SESSION_KEY_STORAGE_KEY,
        JSON.stringify(Array.from(keypair.secretKey))
      );
      console.log("Generated new Session Key:", keypair.publicKey.toBase58());
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || clientSeedHex) return;
    const nextSeed = randomSeed();
    const hex = bytesToHex(nextSeed);
    setClientSeedHex(hex);
    localStorage.setItem(SEED_STORAGE_KEY, hex);
  }, [clientSeedHex]);

  useEffect(() => {
    if (!wallet.publicKey || !clientSeedHex) return;
    setClientSeedBook((prev) => {
      const next = { ...prev, [wallet.publicKey!.toBase58()]: clientSeedHex };
      if (typeof window !== "undefined") {
        localStorage.setItem(SEED_BOOK_STORAGE_KEY, JSON.stringify(next));
      }
      return next;
    });
  }, [wallet.publicKey, clientSeedHex]);

  useEffect(() => {
    if (!serverSeedStorageKey || typeof window === "undefined") return;
    const storedServerSeed = localStorage.getItem(serverSeedStorageKey);
    if (storedServerSeed) {
      setServerSeedHex(storedServerSeed);
    }
  }, [serverSeedStorageKey]);

  useEffect(() => {
    if (
      !serverSeedStorageKey ||
      !serverSeedHex ||
      typeof window === "undefined"
    )
      return;
    localStorage.setItem(serverSeedStorageKey, serverSeedHex);
  }, [serverSeedStorageKey, serverSeedHex]);

  const fetchGame = useCallback(
    async (pdaOverride?: PublicKey) => {
      const activePda = pdaOverride || gamePda;
      if (!activePda) return;
      setLoading(true);
      setError(null);
      try {
        if (!connection) {
          console.error("Connection not initialized");
          return;
        }

        console.log("Fetching game account:", activePda.toBase58());

        // Using standard Web3.js connection for better reliability with current localnet/ngrok setup
        const accountInfo = await connection.getAccountInfo(
          activePda,
          "confirmed"
        );

        if (!accountInfo) {
          console.warn(
            "Game account not found at address:",
            activePda.toBase58()
          );
          setGame(null);
          if (pdaOverride) {
            setError(
              "Table not found at this address. Make sure the dealer has initialized the game. Address: " +
                activePda.toBase58()
            );
          }
          return;
        }

        const data = accountInfo.data;
        const actualLen = data.length;
        console.log("Account data diagnostic:", {
          address: activePda.toBase58(),
          actualLength: actualLen,
          expectedMinLength: 1215, // Approximate new size: 8 + 1207+
        });

        if (actualLen < 1215 && actualLen > 0) {
          console.warn(
            'BUFFER SIZE MISMATCH: This account was created with an older version of the program. Use "Repair Table" to upgrade.'
          );
          setError(
            "Table data is outdated. Please use the Repair button or create a new table."
          );
          setGame(null);
          return;
        }

        const program = getProgram();
        if (!program) return;

        // Still use Anchor for decoding for now as it's the easiest way with the existing IDL
        const gameAccount = await (program.account as any).game.fetch(
          activePda
        );

        const newState: GameState = {
          dealer: gameAccount.dealer.toString(),
          pot: Number(gameAccount.pot),
          turnIndex: gameAccount.turnIndex,
          communityCards: Array.from(gameAccount.communityCards || []),
          deck: Array.from(gameAccount.deck),
          players: gameAccount.players.map((p: any) => ({
            authority: p.authority.toString(),
            chips: Number(p.chips),
            status: p.status,
            currentBet: Number(p.currentBet),
            handCommitment: p.handCommitment
              ? Array.from(p.handCommitment)
              : null,
            revealedHand: Array.from(p.revealedHand || [255, 255]),
          })),
          gameState: gameAccount.gameState,
          deckIndex: gameAccount.deckIndex || 0,
          revealedSeed: gameAccount.revealedSeed
            ? Array.from(gameAccount.revealedSeed)
            : null,
          clientSeedCommitments: Array.from(
            gameAccount.clientSeedCommitments || []
          ).map((commitment: any) =>
            commitment ? Array.from(commitment) : null
          ),
          serverSeedHash: Array.from(gameAccount.serverSeedHash || []),
        };
        setGame(newState);
        return newState;
      } catch (err: any) {
        console.log("Game not found or error:", err);
        setGame(null);
        if (!err.message?.includes("Account does not exist")) {
          setError(err.message || "Failed to fetch game");
        }
        return null;
      } finally {
        setLoading(false);
      }
    },
    [gamePda, getProgram, rpc]
  );

  const initializeGame = useCallback(async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey) {
      throw new Error("Wallet not connected");
    }

    const newId = generateRoomId();
    const [pda] = PublicKey.findProgramAddressSync(
      [Buffer.from("game"), Buffer.from(newId)],
      PROGRAM_ID
    );

    setGamePda(pda);
    setTableId(newId);
    localStorage.setItem(
      `${ACTIVE_TABLE_STORAGE_PREFIX}${wallet.publicKey.toBase58()}`,
      newId
    );

    setLoading(true);
    setError(null);
    try {
      console.log(
        "Initializing game with Room ID:",
        newId,
        "PDA:",
        pda.toBase58()
      );
      // Store the server seed for this table so we can reveal it later
      const seedRaw = new Uint8Array(32).fill(1); // TODO: Use real random seed
      const hexSeed = bytesToHex(seedRaw);
      localStorage.setItem(
        `${SERVER_SEED_STORAGE_PREFIX}${pda.toBase58()}`,
        hexSeed
      );

      // Hash the seed for on-chain commitment
      const serverSeedHash = Array.from(await sha256Bytes(seedRaw));

      const methodBuilder = program.methods.initialize(
        newId,
        serverSeedHash,
        0
      );

      const tx = await methodBuilder
        .accounts({
          game: pda,
          signer: wallet.publicKey,
          mint:
            resolveMint(process.env.NEXT_PUBLIC_SHARK_MINT) || wallet.publicKey,
          systemProgram: SystemProgram.programId,
        } as any)
        .rpc();

      console.log("Initialize success, TX:", tx);
      await fetchGame(pda);
    } catch (err: any) {
      console.error("Initialize error detail:", err);
      setError(err.message || "Failed to initialize game");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [getProgram, resolveMint, wallet.publicKey, fetchGame]);

  const commitClientSeed = useCallback(
    async (seed: Uint8Array) => {
      const program = getProgram();
      if (!program || !wallet.publicKey || !gamePda) {
        throw new Error("Wallet not connected");
      }
      setLoading(true);
      setError(null);
      try {
        const hash = await sha256Bytes(seed);
        console.log("Committing client seed hash:", bytesToHex(hash));

        let builder = program.methods
          .commitClientSeed(Array.from(hash))
          .accounts({
            game: gamePda,
            player: sessionKeypair?.publicKey || wallet.publicKey,
          });

        if (sessionKeypair) {
          builder = builder.signers([sessionKeypair]);
        }

        const tx = await builder.rpc();
        console.log("Commit seed tx:", tx);
        await fetchGame();
      } catch (err: any) {
        console.error("Commit seed error:", err);
        setError(err.message || "Failed to commit seed");
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [getProgram, wallet.publicKey, gamePda, fetchGame, sessionKeypair]
  );

  const revealSeed = useCallback(
    async (seed: Uint8Array | number[]) => {
      const program = getProgram();
      if (!program || !wallet.publicKey || !gamePda) {
        throw new Error("Wallet not connected");
      }
      setLoading(true);
      setError(null);
      try {
        console.log("Revealing server seed...");
        let builder = program.methods.revealSeed(Array.from(seed)).accounts({
          game: gamePda,
          host: sessionKeypair?.publicKey || wallet.publicKey,
        });

        if (sessionKeypair) {
          builder = builder.signers([sessionKeypair]);
        }

        const tx = await builder.rpc();
        console.log("Reveal seed tx:", tx);
        await fetchGame();
      } catch (err: any) {
        console.error("CRITICAL: Reveal seed failed!", err);
        // Diagnostic logging for Anchor 0.32 bundled error bug
        if (err.message?.includes("Unknown action")) {
          console.error("Caught masked Anchor 0.32 error in revealSeed.");
          console.error(
            "This means the on-chain transaction failed validation."
          );
          console.dir(err);
          if (err.logs) {
            console.error("Transaction Logs:", err.logs);
          } else {
            console.error(
              "No logs available. The error object:",
              JSON.stringify(err, null, 2)
            );
          }
        }
        setError(err.message || "Failed to reveal seed");
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [getProgram, wallet.publicKey, gamePda, fetchGame, sessionKeypair]
  );

  const storePlayerCards = useCallback(
    (
      gameId: PublicKey,
      cards: { card1: number; card2: number; salt: number[] }
    ) => {
      const key = `solshark:cards:${gameId.toBase58()}`;
      localStorage.setItem(key, JSON.stringify(cards));
      console.log("✅ Stored player cards for game:", gameId.toBase58());
    },
    []
  );

  const getPlayerCards = useCallback(
    (
      gameId: PublicKey
    ): { card1: number; card2: number; salt: number[] } | null => {
      const key = `solshark:cards:${gameId.toBase58()}`;
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : null;
    },
    []
  );

  const setupCardListener = useCallback(
    async (gameId: PublicKey, playerPubkey: PublicKey) => {
      const program = getProgram();
      if (!program) {
        throw new Error("Program not initialized");
      }

      console.log(
        "Setting up card event listener for game:",
        gameId.toBase58(),
        "player:",
        playerPubkey.toBase58()
      );

      const listener = program.addEventListener(
        "playerCardsDealt",
        (event: any, slot: number) => {
          console.log("Received PlayerCardsDealt event:", event);

          if (event.game.equals(gameId) && event.player.equals(playerPubkey)) {
            const cards = {
              card1: event.card1 as number,
              card2: event.card2 as number,
              salt: Array.from(event.salt) as number[],
            };
            storePlayerCards(gameId, cards);
            console.log("✅ Player cards received and stored!", cards);
          }
        }
      );

      return listener;
    },
    [getProgram, storePlayerCards]
  );

  const joinGame = useCallback(
    async (
      amount: number,
      config?: TokenPaymentConfig & { pdaOverride?: PublicKey }
    ): Promise<SendResult> => {
      const program = getProgram();
      if (!program || !wallet.publicKey) {
        throw new Error("Wallet not connected");
      }

      // Resolve PDA: use override (explicit), then gamePda (active session)
      let targetPda = config?.pdaOverride || gamePda;
      if (!targetPda) {
        throw new Error(
          "No active table selected. Please enter a Room ID or create a new table."
        );
      }

      setLoading(true);
      setError(null);
      try {
        const tokenMint =
          resolveMint(config?.tokenMint) ||
          resolveMint(process.env.NEXT_PUBLIC_SHARK_MINT) ||
          wallet.publicKey;
        const decimals = config?.decimals ?? 9;
        // IMPORTANT: amountIsRaw should default to false because UI passes human readable numbers (0.1, 1, etc)
        const amountIsRaw = config?.amountIsRaw ?? false;

        // Manual calculation of token accounts since targetPda might have just been resolved
        const playerAta = findAssociatedTokenAddress(
          tokenMint,
          wallet.publicKey
        );
        const vault = findVaultAddress(targetPda, tokenMint);
        const vaultAuthority = findVaultAuthority(targetPda);
        const splAccounts = {
          mint: tokenMint,
          playerTokenAccount: playerAta,
          vault,
          vaultAuthority,
          tokenProgram: TOKEN_PROGRAM_ID,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        };

        const targetFeePayer =
          tokenMint && SHARK_MINT && tokenMint.equals(SHARK_MINT)
            ? resolveMint(config?.feePayer) ?? SHARK_RELAYER ?? wallet.publicKey
            : wallet.publicKey;

        const lamports = amountIsRaw
          ? Math.round(amount)
          : Math.round(amount * 10 ** decimals);

        console.log("--- JOIN GAME DIAGNOSTICS ---");
        console.log("User Input Amount:", amount);
        console.log("Is Raw Amount?", amountIsRaw);
        console.log("Decimals:", decimals);
        console.log("Calculated Lamports (u64):", lamports);
        console.log("Token Mint:", tokenMint.toBase58());
        console.log("Wallet Account:", wallet.publicKey.toBase58());

        const methodBuilder = program.methods
          .joinGame(
            "Player",
            new BN(lamports),
            sessionKeypair?.publicKey || null
          )
          .accounts({
            game: targetPda,
            player: wallet.publicKey,
            ...splAccounts,
          } as any);

        // Robust check for WSOL (Native SOL)
        const isWSOL =
          tokenMint.equals(NATIVE_MINT) ||
          tokenMint.toBase58() ===
            "So11111111111111111111111111111111111111112";

        if (isWSOL && connection) {
          console.log("WSOL Detected: Checking Player ATA...");
          const playerAta = splAccounts.playerTokenAccount;
          const ataInfo = await connection.getAccountInfo(playerAta);

          const preInstructions: TransactionInstruction[] = [];

          if (!ataInfo) {
            console.log(
              "WSOL ATA missing. Adding CREATE instruction for:",
              playerAta.toBase58()
            );
            preInstructions.push(
              createAssociatedTokenAccountInstruction(
                wallet.publicKey,
                playerAta,
                wallet.publicKey,
                NATIVE_MINT
              )
            );
          } else {
            console.log(
              "WSOL ATA exists. Balance check skipped, wrapping explicitly."
            );
          }

          console.log(
            "Adding WRAP (Transfer + SyncNative) for:",
            lamports,
            "lamports"
          );
          preInstructions.push(
            SystemProgram.transfer({
              fromPubkey: wallet.publicKey,
              toPubkey: playerAta,
              lamports,
            })
          );

          preInstructions.push(createSyncNativeInstruction(playerAta));

          methodBuilder.preInstructions(preInstructions);
        }

        console.log("Sending transaction through wallet...");
        const result = await sendWithOptionalFeePayer(
          methodBuilder,
          targetFeePayer
        );

        if (result.type === "submitted") {
          console.log("Transaction submitted successfully!", result.signature);

          // Wait a bit for the transaction to be processed by the validator
          // before fetching the fresh game state for seed commitment
          await new Promise((resolve) => setTimeout(resolve, 1000));

          // Each player must commit their own seed for the provably fair protocol
          console.log("Auto-committing client seed after joining...");
          try {
            const seedBytes = hexToBytes(
              clientSeedHex || bytesToHex(randomSeed())
            );
            const seedStorageKey = `${SEED_BOOK_STORAGE_KEY}:${targetPda.toBase58()}`;

            const freshGame = await fetchGame(targetPda);
            if (freshGame) {
              for (let i = 0; i < 6; i++) {
                if (
                  freshGame.players[i].authority ===
                  wallet.publicKey?.toBase58()
                ) {
                  const isolatedSeedKey = `${seedStorageKey}:player:${wallet.publicKey?.toBase58()}`;
                  localStorage.setItem(isolatedSeedKey, bytesToHex(seedBytes));
                  localStorage.setItem(
                    `${seedStorageKey}:slot${i}`,
                    bytesToHex(seedBytes)
                  );
                  console.log(
                    `Stored seed for player ${wallet.publicKey?.toBase58()} at slot ${i}`
                  );
                  break;
                }
              }
            }

            await commitClientSeed(seedBytes);
            console.log("Client seed committed successfully!");
          } catch (seedErr: any) {
            // If seed already committed, that's fine
            if (
              seedErr.message?.includes("AlreadyCommitted") ||
              seedErr.message?.includes("ClientSeedAlreadyCommitted")
            ) {
              console.log("Seed was already committed, skipping.");
            } else {
              console.warn("Failed to auto-commit seed:", seedErr.message);
              // Don't throw - joining succeeded, seed commit is secondary
            }
          }
        }
        return result;
      } catch (err: any) {
        console.error("CRITICAL JOIN ERROR:", err);
        setError(err.message || "Failed to join game");
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [
      getProgram,
      wallet.publicKey,
      connection,
      gamePda,
      resolveMint,
      buildTokenAccounts,
      sendWithOptionalFeePayer,
      fetchGame,
      commitClientSeed,
      clientSeedHex,
      sessionKeypair,
    ]
  );

  const placeBet = useCallback(
    async (
      amount: number,
      config?: TokenPaymentConfig
    ): Promise<SendResult> => {
      const program = getProgram();
      if (!program || !wallet.publicKey || !gamePda) {
        throw new Error("Wallet not connected");
      }
      setLoading(true);
      setError(null);
      try {
        const tokenMint = resolveMint(config?.tokenMint);
        const decimals = config?.decimals ?? 9;
        const amountIsRaw = config?.amountIsRaw ?? true;

        const lamports = amountIsRaw
          ? Math.round(amount)
          : Math.round(amount * 10 ** decimals);
        let builder = program.methods.placeBet(new BN(lamports)).accounts({
          game: gamePda,
          player: sessionKeypair?.publicKey || wallet.publicKey,
        });

        if (sessionKeypair) {
          builder = builder.signers([sessionKeypair]);
        }

        const result = await sendWithOptionalFeePayer(
          builder,
          sessionKeypair?.publicKey || wallet.publicKey
        );
        if (result.type === "submitted") {
          await fetchGame();
        }
        return result;
      } catch (err: any) {
        console.error("Bet error:", err);
        setError(err.message || "Failed to place bet");
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [
      getProgram,
      publicKey,
      gamePda,
      resolveMint,
      sendWithOptionalFeePayer,
      fetchGame,
    ]
  );

  const fold = useCallback(async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) {
      throw new Error("Wallet not connected");
    }
    setLoading(true);
    setError(null);
    try {
      let builder = program.methods.fold().accounts({
        game: gamePda,
        player: sessionKeypair?.publicKey || wallet.publicKey,
      });

      if (sessionKeypair) {
        builder = builder.signers([sessionKeypair]);
      }

      await builder.rpc();
      await fetchGame();
    } catch (err: any) {
      console.error("Fold error:", err);
      setError(err.message || "Failed to fold");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [getProgram, wallet.publicKey, gamePda, fetchGame]);

  const checkCall = useCallback(async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) {
      throw new Error("Wallet not connected");
    }
    setLoading(true);
    setError(null);
    try {
      let builder = program.methods.checkCall().accounts({
        game: gamePda,
        player: sessionKeypair?.publicKey || wallet.publicKey,
      });

      if (sessionKeypair) {
        builder = builder.signers([sessionKeypair]);
      }

      await builder.rpc();
      await fetchGame();
    } catch (err: any) {
      console.error("Check/Call error:", err);
      setError(err.message || "Failed to check/call");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [getProgram, wallet.publicKey, gamePda, fetchGame]);

  const nextTurn = useCallback(async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) {
      throw new Error("Wallet not connected");
    }
    setLoading(true);
    setError(null);
    try {
      let builder = program.methods.nextTurn().accounts({
        game: gamePda,
        signer: sessionKeypair?.publicKey || wallet.publicKey,
      });

      if (sessionKeypair) {
        builder = builder.signers([sessionKeypair]);
      }

      await builder.rpc();
      await fetchGame();
    } catch (err: any) {
      console.error("Next turn error:", err);
      setError(err.message || "Failed to move to next turn");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [getProgram, wallet.publicKey, gamePda, fetchGame]);

  const startGame = useCallback(async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) {
      throw new Error("Wallet not connected");
    }
    setLoading(true);
    setError(null);
    try {
      // STEP 1: Host must reveal the server seed if not already revealed
      // The seed was stored in localStorage during initializeGame
      const storedSeed = localStorage.getItem(
        `${SERVER_SEED_STORAGE_PREFIX}${gamePda.toBase58()}`
      );
      if (storedSeed) {
        console.log("Host revealing seed before starting...");
        const seedBytes = hexToBytes(storedSeed);
        await revealSeed(Array.from(seedBytes));
      } else {
        console.warn(
          "No server seed found in localStorage for this table, trying fallback..."
        );
        // Fallback to the default seed if missing (matches initializeGame default)
        await revealSeed(Array.from(new Uint8Array(32).fill(1)));
      }

      // STEP 2: Fetch current game state to identify active players
      console.log("Fetching game state to identify active players...");
      const currentGame = await fetchGame();

      // Use freshly fetched game state
      const gameState = currentGame || game;
      if (!gameState) {
        throw new Error("Failed to fetch game state");
      }

      // STEP 3: Verify all active players have committed their seeds
      // NOTE: The host does NOT commit seeds for other players - each player
      // must commit their own seed. The host only provides the raw seeds
      // (which must match the commitments) when starting the game.
      console.log("Checking client seed commitments...");
      const clientSeeds: Uint8Array[] = [];
      const seedStorageKey = `${SEED_BOOK_STORAGE_KEY}:${gamePda.toBase58()}`;

      for (let i = 0; i < 6; i++) {
        // Check if player is active and needs a seed
        if (gameState.players[i].status === 1) {
          const playerHasCommitment =
            gameState.clientSeedCommitments[i] !== null;
          if (!playerHasCommitment) {
            console.error(
              `Player slot ${i} (${gameState.players[i].authority}) has NOT committed their seed!`
            );
            throw new Error(
              `Player at slot ${i} must commit their seed before the game can start. Each player needs to click "Ready" or have their client auto-commit.`
            );
          }

          // Try to retrieve the stored seed for this slot (only works if this client stored it)
          const slotKey = `${seedStorageKey}:slot${i}`;
          const storedSeed = localStorage.getItem(slotKey);
          if (storedSeed) {
            clientSeeds.push(hexToBytes(storedSeed));
            console.log(`Retrieved seed for slot ${i} from local storage`);
          } else {
            // Generate a dummy seed - this will fail on-chain verification if the
            // real seed doesn't match, but that's expected for remote players
            // In production, players would reveal their seeds to the host via a side channel
            console.warn(
              `No stored seed for slot ${i} - using zero seed (will fail if not our player)`
            );
            clientSeeds.push(new Uint8Array(32));
          }
        } else {
          // Inactive slot - use empty seed
          clientSeeds.push(new Uint8Array(32));
        }
      }

      console.log("Seed verification complete. Starting game...");

      // STEP 4: Setup event listener to receive player cards
      console.log("Setting up event listener for player cards...");
      const cardListener = await setupCardListener(gamePda, wallet.publicKey);

      try {
        // STEP 5: Now start the game with the client seeds
        console.log("Starting game with seeds...");
        const clientSeedsArray = clientSeeds.map((seed) => Array.from(seed));

        console.log("Using Accounts for startGame:", {
          game: gamePda.toBase58(),
          host: (sessionKeypair?.publicKey || wallet.publicKey).toBase58(),
        });

        // Using fluent API to avoid mutability issues
        let builder = program.methods.startGame(clientSeedsArray).accounts({
          game: gamePda,
          host: sessionKeypair?.publicKey || wallet.publicKey,
        });

        if (sessionKeypair) {
          builder = builder.signers([sessionKeypair]);
        }

        const tx = await builder.rpc();
        console.log("Start game tx:", tx);

        await new Promise((resolve) => setTimeout(resolve, 2000));

        await fetchGame();
      } finally {
        setTimeout(() => {
          if (cardListener) {
            program.removeEventListener(cardListener);
            console.log("Event listener cleaned up");
          }
        }, 30000);
      }
    } catch (err: any) {
      console.error("CRITICAL: Start game failed!", err);
      // Diagnostic logging for Anchor 0.32 bundled error bug
      let errorMsg = err.message || "Failed to start game";

      if (err.message?.includes("Unknown action") || err.logs) {
        console.error("DEBUG: On-chain transaction logs detected.");
        if (err.logs) {
          console.error("Detailed Logs:", err.logs);
          // Look for specific poker errors in logs
          const logStr = err.logs.join(" ");
          if (logStr.includes("SeedNotRevealed"))
            errorMsg =
              "Critical: Server seed not revealed. Try refreshing host page.";
          if (logStr.includes("ClientSeedMismatch"))
            errorMsg =
              "Critical: Client seed mismatch. Re-joining recommended.";
          if (logStr.includes("NotEnoughPlayers"))
            errorMsg = "Not enough players are ready.";
          if (logStr.includes("MissingClientCommitment"))
            errorMsg = "A player hasn't committed their seed yet.";
          if (logStr.includes("GameInProgress"))
            errorMsg = "The game is already in progress.";
          if (logStr.includes("NotHost"))
            errorMsg = "Only the table host can start the game.";
          if (logStr.includes("Unauthorized"))
            errorMsg = "Unauthorized action.";

          if (logStr.includes("0x17cf"))
            errorMsg = "Error: Server seed not revealed.";
          if (logStr.includes("0x17d1"))
            errorMsg = "Error: Client seed mismatch.";
          if (logStr.includes("0x17bf"))
            errorMsg = "Error: Not enough players.";
          if (logStr.includes("0x17cf"))
            errorMsg = "Error: Missing client commitment.";
        }
      }
      setError(errorMsg);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [
    getProgram,
    wallet.publicKey,
    gamePda,
    fetchGame,
    sessionKeypair,
    revealSeed,
    commitClientSeed,
    game,
  ]);

  const leaveGame = useCallback(async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) {
      throw new Error("Wallet not connected");
    }
    setLoading(true);
    setError(null);
    try {
      // For leaveGame, we use the SHARK_MINT or fallback to wallet
      const tokenMint =
        resolveMint(process.env.NEXT_PUBLIC_SHARK_MINT) || wallet.publicKey;
      const splAccounts = buildTokenAccounts(tokenMint);

      // --- LEAVE GAME DIAGNOSTICS ---
      console.log("--- LEAVE GAME DIAGNOSTICS ---");
      console.log("Game PDA:", gamePda.toBase58());
      console.log("Player:", wallet.publicKey.toBase58());
      console.log("Token Mint:", tokenMint.toBase58());
      console.log(
        "Player Token Account:",
        splAccounts.playerTokenAccount.toBase58()
      );
      console.log("Vault:", splAccounts.vault.toBase58());
      console.log("Vault Authority:", splAccounts.vaultAuthority.toBase58());
      console.log("--- END DIAGNOSTICS ---");

      await program.methods
        .leaveGame()
        .accounts({
          game: gamePda,
          player: wallet.publicKey,
          ...splAccounts,
        } as any)
        .rpc();
      await fetchGame();
    } catch (err: any) {
      console.error("Leave game error:", err);

      // Check for timeout error - often the tx actually succeeds on-chain but confirmation message is lost
      if (
        err.name === "TransactionExpiredTimeoutError" ||
        err.message?.includes("timeout")
      ) {
        console.log(
          "Detected timeout error, verifying if transaction actually succeeded..."
        );
        // Give the chain a moment to index
        await new Promise((res) => setTimeout(res, 2000));
        const updatedGame = (await fetchGame()) as GameState | null;

        // If the player is no longer in the game, it was a success!
        const stillInGame = updatedGame?.players.some(
          (p: PlayerState) =>
            p.authority === wallet.publicKey?.toString() && p.status !== 0
        );
        if (!stillInGame) {
          console.log("Recovery: Player successfully left despite timeout.");
          return;
        }
      }

      console.error("Full error object:", JSON.stringify(err, null, 2));
      setError(err.message || "Failed to leave game");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [
    getProgram,
    wallet.publicKey,
    gamePda,
    resolveMint,
    buildTokenAccounts,
    fetchGame,
  ]);

  const sitOut = useCallback(async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) {
      throw new Error("Wallet not connected");
    }
    setLoading(true);
    setError(null);
    try {
      console.log("Sitting out...");
      let builder = program.methods.sitOut().accounts({
        game: gamePda,
        player: sessionKeypair?.publicKey || wallet.publicKey,
      });

      if (sessionKeypair) {
        builder = builder.signers([sessionKeypair]);
      }

      const tx = await builder.rpc();
      console.log("Sit out tx:", tx);
      await fetchGame();
    } catch (err: any) {
      console.error("Sit out error:", err);
      setError(err.message || "Failed to sit out");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [getProgram, wallet.publicKey, gamePda, fetchGame, sessionKeypair]);

  const sitIn = useCallback(async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) {
      throw new Error("Wallet not connected");
    }
    setLoading(true);
    setError(null);
    try {
      let builder = program.methods.sitIn().accounts({
        game: gamePda,
        player: sessionKeypair?.publicKey || wallet.publicKey,
      });

      if (sessionKeypair) {
        builder = builder.signers([sessionKeypair]);
      }

      const tx = await builder.rpc();
      console.log("Sit in tx:", tx);
      await fetchGame();
    } catch (err: any) {
      console.error("Sit in error:", err);
      setError(err.message || "Failed to sit in");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [getProgram, wallet.publicKey, gamePda, sessionKeypair, fetchGame]);

  const revealHand = useCallback(async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) {
      throw new Error("Wallet not connected");
    }

    const cards = getPlayerCards(gamePda);
    if (!cards) {
      throw new Error(
        "Card data not found in localStorage. Cannot reveal hand without card data."
      );
    }

    setLoading(true);
    setError(null);
    try {
      console.log("Revealing hand with cards:", {
        card1: cards.card1,
        card2: cards.card2,
      });

      let builder = program.methods
        .revealHand(
          cards.card1,
          cards.card2,
          Array.from(cards.salt.slice(0, 8))
        )
        .accounts({
          game: gamePda,
          player: sessionKeypair?.publicKey || wallet.publicKey,
        });

      if (sessionKeypair) {
        builder = builder.signers([sessionKeypair]);
      }

      const tx = await builder.rpc();
      console.log("Reveal hand tx:", tx);
      await fetchGame();
    } catch (err: any) {
      console.error("Reveal hand error:", err);
      setError(err.message || "Failed to reveal hand");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [
    getProgram,
    wallet.publicKey,
    gamePda,
    sessionKeypair,
    fetchGame,
    getPlayerCards,
  ]);

  const closeGame = useCallback(async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !gamePda) {
      throw new Error("Wallet not connected");
    }
    setLoading(true);
    setError(null);
    try {
      await program.methods
        .closeGame()
        .accounts({
          game: gamePda,
          host: wallet.publicKey,
          systemProgram: SystemProgram.programId,
        } as any)
        .rpc();

      setGame(null);
      setError(null);
      console.log("Game closed successfully");
    } catch (err: any) {
      console.error("Close game error:", err);
      setError(err.message || "Failed to close game");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [getProgram, wallet.publicKey, gamePda]);

  // Computed helpers
  const isPlayerInGame =
    game?.players.some(
      (p) => p.authority === wallet.publicKey?.toString() && p.status !== 0
    ) ?? false;

  const currentPlayerIndex =
    game?.players.findIndex(
      (p) => p.authority === wallet.publicKey?.toString() && p.status !== 0
    ) ?? -1;

  const isHost = game?.dealer === wallet.publicKey?.toString();

  const activePlayerCount =
    game?.players.filter((p) => p.status === 1).length ?? 0;

  const isSittingOut =
    currentPlayerIndex >= 0 && game?.players[currentPlayerIndex]?.status === 3;

  return {
    game,
    loading,
    error,
    gamePda,
    tableId,
    // Computed helpers
    isPlayerInGame,
    currentPlayerIndex,
    isHost,
    activePlayerCount,
    isSittingOut,
    // Actions
    fetchGame,
    initializeGame,
    joinGame,
    placeBet,
    fold,
    checkCall,
    nextTurn,
    startGame,
    leaveGame,
    sitOut,
    sitIn,
    commitClientSeed,
    revealSeed,
    revealHand,
    closeGame,
    setRoomId,
  };
}
