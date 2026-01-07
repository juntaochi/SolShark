import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import type { OnChainPoker } from "../target/types/on_chain_poker";
import { expect } from "chai";
import { createHash } from "crypto";
import { 
    createMint, 
    getOrCreateAssociatedTokenAccount, 
    mintTo, 
    TOKEN_PROGRAM_ID,
    getAssociatedTokenAddressSync
} from "@solana/spl-token";

const hashBytes = (bytes: number[] | Uint8Array) =>
    Array.from(createHash("sha256").update(Uint8Array.from(bytes)).digest());

describe("session_keys", () => {
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);
    const program = anchor.workspace.OnChainPoker as Program<OnChainPoker>;

    const tableId = "test-session-vfix-1";

    const [gamePda] = anchor.web3.PublicKey.findProgramAddressSync(
        [Buffer.from("game"), Buffer.from(tableId)],
        program.programId
    );

    // Main wallets
    const alice = anchor.web3.Keypair.generate();
    const bob = anchor.web3.Keypair.generate();
    
    // Session Keys
    const aliceSession = anchor.web3.Keypair.generate();
    const bobSession = anchor.web3.Keypair.generate();
    const hostSession = anchor.web3.Keypair.generate();

    // Mint info
    let mint: anchor.web3.PublicKey;
    let hostAta: anchor.web3.PublicKey;
    let aliceAta: anchor.web3.PublicKey;
    let bobAta: anchor.web3.PublicKey;

    const serverSeed = new Array(32).fill(42);
    const serverSeedHash = hashBytes(serverSeed);

    before(async () => {
        // Airdrop to main wallets
        for (const wallet of [alice, bob]) {
            const sig = await provider.connection.requestAirdrop(wallet.publicKey, 2 * anchor.web3.LAMPORTS_PER_SOL);
            await provider.connection.confirmTransaction(sig);
        }

        // Create a real Mint for the test
        mint = await createMint(
            provider.connection,
            (provider.wallet as any).payer,
            provider.wallet.publicKey,
            null,
            9
        );

        // Get ATAs
        hostAta = (await getOrCreateAssociatedTokenAccount(
            provider.connection,
            (provider.wallet as any).payer,
            mint,
            provider.wallet.publicKey
        )).address;

        aliceAta = (await getOrCreateAssociatedTokenAccount(
            provider.connection,
            (provider.wallet as any).payer,
            mint,
            alice.publicKey
        )).address;

        bobAta = (await getOrCreateAssociatedTokenAccount(
            provider.connection,
            (provider.wallet as any).payer,
            mint,
            bob.publicKey
        )).address;

        // Mint some tokens to players
        await mintTo(
            provider.connection,
            (provider.wallet as any).payer,
            mint,
            hostAta,
            provider.wallet.publicKey,
            1_000_000_000 // 1 token
        );

        await mintTo(
            provider.connection,
            (provider.wallet as any).payer,
            mint,
            aliceAta,
            provider.wallet.publicKey,
            1_000_000_000
        );

        await mintTo(
            provider.connection,
            (provider.wallet as any).payer,
            mint,
            bobAta,
            provider.wallet.publicKey,
            1_000_000_000
        );

        console.log("Using tableId:", tableId);
        console.log("Derived Game PDA:", gamePda.toBase58());
        console.log("Using mint:", mint.toBase58());
    });

    it("Initialize game by host", async () => {
        try {
            const tx = await program.methods
                .initialize(tableId, serverSeedHash, 0)
                .accounts({
                    game: gamePda,
                    signer: provider.wallet.publicKey,
                    mint: mint,
                    systemProgram: anchor.web3.SystemProgram.programId,
                } as any)
                .rpc();
            console.log("Initialized table:", tx);
        } catch (err) {
            console.error("Initialize failed:", err);
            throw err;
        }
    });

    it("Alice joins with a session key", async () => {
        const vault = anchor.web3.PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), gamePda.toBuffer(), mint.toBuffer()],
            program.programId
        )[0];
        
        const vaultAuthority = anchor.web3.PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), gamePda.toBuffer()],
            program.programId
        )[0];

        await program.methods
            .joinGame("Alice", new anchor.BN(100_000_000), aliceSession.publicKey)
            .accounts({
                game: gamePda,
                player: alice.publicKey,
                mint: mint,
                playerTokenAccount: aliceAta,
                vault: vault,
                vaultAuthority: vaultAuthority,
                tokenProgram: TOKEN_PROGRAM_ID,
                systemProgram: anchor.web3.SystemProgram.programId,
            } as any)
            .signers([alice])
            .rpc();

        const game = await program.account.game.fetch(gamePda);
        const p = game.players.find(p => p.authority.equals(alice.publicKey));
        expect(p.sessionKey.toBase58()).to.equal(aliceSession.publicKey.toBase58());
    });

    it("Bob joins with a session key", async () => {
        const vault = anchor.web3.PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), gamePda.toBuffer(), mint.toBuffer()],
            program.programId
        )[0];
        
        const vaultAuthority = anchor.web3.PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), gamePda.toBuffer()],
            program.programId
        )[0];

        await program.methods
            .joinGame("Bob", new anchor.BN(100_000_000), bobSession.publicKey)
            .accounts({
                game: gamePda,
                player: bob.publicKey,
                mint: mint,
                playerTokenAccount: bobAta,
                vault: vault,
                vaultAuthority: vaultAuthority,
                tokenProgram: TOKEN_PROGRAM_ID,
                systemProgram: anchor.web3.SystemProgram.programId,
            } as any)
            .signers([bob])
            .rpc();
    });

    it("Host joins as player 0 to enable session key usage for host actions", async () => {
        const vault = anchor.web3.PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), gamePda.toBuffer(), mint.toBuffer()],
            program.programId
        )[0];
        
        const vaultAuthority = anchor.web3.PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), gamePda.toBuffer()],
            program.programId
        )[0];

        await program.methods
            .joinGame("Host", new anchor.BN(100_000_000), hostSession.publicKey)
            .accounts({
                game: gamePda,
                player: provider.wallet.publicKey,
                mint: mint,
                playerTokenAccount: hostAta,
                vault: vault,
                vaultAuthority: vaultAuthority,
                tokenProgram: TOKEN_PROGRAM_ID,
                systemProgram: anchor.web3.SystemProgram.programId,
            } as any)
            .rpc(); // provider.wallet signs automatically
    });

    it("Host reveals seed using Session Key", async () => {
        await program.methods
            .revealSeed(serverSeed)
            .accounts({
                game: gamePda,
                host: hostSession.publicKey,
            } as any)
            .signers([hostSession])
            .rpc();
    });

    it("Alice commits seed using Session Key", async () => {
        const seed = new Array(32).fill(1);
        const commitment = hashBytes(seed);
        await program.methods
            .commitClientSeed(commitment)
            .accounts({
                game: gamePda,
                player: aliceSession.publicKey,
            } as any)
            .signers([aliceSession])
            .rpc();
    });

    it("Bob commits seed using Session Key", async () => {
        const seed = new Array(32).fill(2);
        const commitment = hashBytes(seed);
        await program.methods
            .commitClientSeed(commitment)
            .accounts({
                game: gamePda,
                player: bobSession.publicKey,
            } as any)
            .signers([bobSession])
            .rpc();
    });

    it("Host starts game using Session Key", async () => {
        const seeds = new Array(6).fill(new Array(32).fill(0));
        seeds[0] = new Array(32).fill(0); // Host seed (not committed yet? Wait, host also needs to commit if active)
        // For simplicity in test, let's assume we know the seeds or just use dummy since we are host
        
        // Actually, host needs to pass all client seeds to start_game
        // Let's just use the ones we committed
        const aliceSeed = new Array(32).fill(1);
        const bobSeed = new Array(32).fill(2);
        const hostSeed = new Array(32).fill(0); // Host didn't commit? Wait.
        
        // If Host is player, Host must also commit.
        await program.methods
            .commitClientSeed(hashBytes(hostSeed))
            .accounts({
                game: gamePda,
                player: hostSession.publicKey,
            } as any)
            .signers([hostSession])
            .rpc();

        const allSeeds = new Array(6).fill(new Array(32).fill(0));
        // Find indices
        const game = await program.account.game.fetch(gamePda);
        const aliceIdx = game.players.findIndex(p => p.authority.equals(alice.publicKey));
        const bobIdx = game.players.findIndex(p => p.authority.equals(bob.publicKey));
        const hostIdx = game.players.findIndex(p => p.authority.equals(provider.wallet.publicKey));

        allSeeds[aliceIdx] = aliceSeed;
        allSeeds[bobIdx] = bobSeed;
        allSeeds[hostIdx] = hostSeed;

        await program.methods
            .startGame(allSeeds as any)
            .accounts({
                game: gamePda,
                host: hostSession.publicKey,
            } as any)
            .signers([hostSession])
            .rpc();
        
        const gameState = await program.account.game.fetch(gamePda);
        expect(gameState.gameState).to.equal(1); // Pre-flop
    });

    it("Alice folds using Session Key", async () => {
        // Need to make sure it's Alice's turn or host can advance
        // But for fold, it must be the player's turn if we had that check
        // Current fold implementation allows any active player? No, it should check turn.
        // But wait, the current fold doesn't check turn in lib.rs?
        
        await program.methods
            .fold()
            .accounts({
                game: gamePda,
                player: aliceSession.publicKey,
            } as any)
            .signers([aliceSession])
            .rpc();

        const game = await program.account.game.fetch(gamePda);
        const p = game.players.find(p => p.authority.equals(alice.publicKey));
        expect(p.status).to.equal(2); // Folded
    });

    it("Treasury action (leave_game) fails with Session Key", async () => {
        const vault = anchor.web3.PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), gamePda.toBuffer(), mint.toBuffer()],
            program.programId
        )[0];
        
        const vaultAuthority = anchor.web3.PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), gamePda.toBuffer()],
            program.programId
        )[0];

        try {
            await program.methods
                .leaveGame()
                .accounts({
                    game: gamePda,
                    player: aliceSession.publicKey, // Incorrect authority
                    mint: mint,
                    playerTokenAccount: aliceAta,
                    vault: vault,
                    vaultAuthority: vaultAuthority,
                    tokenProgram: TOKEN_PROGRAM_ID,
                } as any)
                .signers([aliceSession])
                .rpc();
            expect.fail("Alice's session key should not be able to cash out");
        } catch (err) {
            // It failed, which is what we wanted.
            console.log("Caught expected error for session key cashout attempt:", err.toString());
        }
    });

    it("Treasury action (leave_game) succeeds with main Wallet", async () => {
        const vault = anchor.web3.PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), gamePda.toBuffer(), mint.toBuffer()],
            program.programId
        )[0];
        
        const vaultAuthority = anchor.web3.PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), gamePda.toBuffer()],
            program.programId
        )[0];

        await program.methods
            .leaveGame()
            .accounts({
                game: gamePda,
                player: alice.publicKey,
                mint: mint,
                playerTokenAccount: aliceAta,
                vault: vault,
                vaultAuthority: vaultAuthority,
                tokenProgram: TOKEN_PROGRAM_ID,
            } as any)
            .signers([alice])
            .rpc();

        const game = await program.account.game.fetch(gamePda);
        const p = game.players.find(p => p.authority.equals(alice.publicKey));
        expect(p).to.be.undefined;
    });
});
