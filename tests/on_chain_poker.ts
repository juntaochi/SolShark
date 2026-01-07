import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import type { OnChainPoker } from "../target/types/on_chain_poker";
import { expect } from "chai";
import { createHash } from "crypto";

const ZERO_SEED = new Array(32).fill(0);
const makeSeed = (value: number) => new Array(32).fill(value);
const hashBytes = (bytes: number[] | Uint8Array) =>
    Array.from(createHash("sha256").update(Uint8Array.from(bytes)).digest());

const toU64 = (bytes: number[]) => {
    let value = 0n;
    for (let i = 0; i < 8; i++) {
        value |= BigInt(bytes[i]) << BigInt(8 * i);
    }
    return value;
};

const lcgShuffle = (seedBytes: number[]) => {
    const deck = Array.from({ length: 52 }, (_, i) => i);
    const a = 6364136223846793005n;
    const c = 1442695040888963407n;
    const mask = (1n << 64n) - 1n;
    let seed = toU64(seedBytes.slice(0, 8));

    for (let i = 51; i >= 1; i--) {
        seed = (seed * a + c) & mask;
        const j = Number(seed % BigInt(i + 1));
        const temp = deck[i];
        deck[i] = deck[j];
        deck[j] = temp;
    }

    return deck;
};

describe("on_chain_poker", () => {
    // Configure the client to use the local cluster.
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);

    const program = anchor.workspace.OnChainPoker as Program<OnChainPoker>;

    // Game PDA derivation
    const [gamePda] = anchor.web3.PublicKey.findProgramAddressSync(
        [Buffer.from("game"), provider.wallet.publicKey.toBuffer()],
        program.programId
    );

    // Test players
    const player2 = anchor.web3.Keypair.generate();
    const player3 = anchor.web3.Keypair.generate();
    const player4 = anchor.web3.Keypair.generate();
    const playerDuplicate = anchor.web3.Keypair.generate();

    const serverSeed = makeSeed(42);
    const serverSeedHash = hashBytes(serverSeed);

    const seedBook = new Map<string, number[]>([
        [player2.publicKey.toBase58(), makeSeed(2)],
        [playerDuplicate.publicKey.toBase58(), makeSeed(3)],
        [player3.publicKey.toBase58(), makeSeed(4)],
        [player4.publicKey.toBase58(), makeSeed(5)],
    ]);

    const signerBook = new Map<string, anchor.web3.Keypair>([
        [player2.publicKey.toBase58(), player2],
        [playerDuplicate.publicKey.toBase58(), playerDuplicate],
        [player3.publicKey.toBase58(), player3],
        [player4.publicKey.toBase58(), player4],
    ]);

    const buildClientSeeds = async () => {
        const state = await program.account.game.fetch(gamePda);
        return state.players.map((p: any) => seedBook.get(p.authority.toBase58()) ?? ZERO_SEED);
    };

    const deriveFinalSeed = async (clientSeeds: number[][]) => {
        const material = Buffer.concat([
            Buffer.from(serverSeed),
            ...clientSeeds.map((s) => Buffer.from(s)),
            Buffer.from(gamePda.toBuffer()),
        ]);
        return Array.from(createHash("sha256").update(material).digest());
    };

    it("Is initialized!", async () => {
        const tx = await program.methods
            .initialize(serverSeedHash, 0)
            .accounts({
                game: gamePda,
                signer: provider.wallet.publicKey,
                mint: provider.wallet.publicKey,
                systemProgram: anchor.web3.SystemProgram.programId,
            })
            .rpc();

        console.log("Initialize Init Signature:", tx);

        const gameAccount = await program.account.game.fetch(gamePda);
        expect(gameAccount.dealer.toBase58()).to.equal(provider.wallet.publicKey.toBase58());
        expect(gameAccount.gameState).to.equal(0);
    });

    it("Allows a player to join", async () => {
        const signature = await provider.connection.requestAirdrop(
            player2.publicKey,
            2 * anchor.web3.LAMPORTS_PER_SOL
        );
        await provider.connection.confirmTransaction(signature);

        const tx = await program.methods
            .joinGame("Alice", new anchor.BN(200_000_000)) // 0.2 SOL
            .accounts({
                game: gamePda,
                player: player2.publicKey,
                systemProgram: anchor.web3.SystemProgram.programId,
                mint: provider.wallet.publicKey,
                playerTokenAccount: provider.wallet.publicKey,
            } as any)
            .signers([player2])
            .rpc();

        console.log("Join Game Signature:", tx);

        const gameAccount = await program.account.game.fetch(gamePda);
        const joinedPlayer = gameAccount.players.find((p: any) => p.authority.toBase58() === player2.publicKey.toBase58());

        expect(joinedPlayer).to.not.be.undefined;
        expect(joinedPlayer.status).to.equal(1); // Active
        expect(joinedPlayer.chips.toNumber()).to.equal(200_000_000); // 0.2 SOL Buy-in check
    });

    it("Prevents a player from joining twice", async () => {
        const airdropSig = await provider.connection.requestAirdrop(playerDuplicate.publicKey, anchor.web3.LAMPORTS_PER_SOL);
        await provider.connection.confirmTransaction(airdropSig);
        
        await program.methods
            .joinGame("Bob", new anchor.BN(200_000_000))
            .accounts({
                game: gamePda,
                player: playerDuplicate.publicKey,
                mint: provider.wallet.publicKey,
                playerTokenAccount: provider.wallet.publicKey,
            } as any)
            .signers([playerDuplicate])
            .rpc();

        try {
            await program.methods
                .joinGame("Bob", new anchor.BN(200_000_000))
                .accounts({
                    game: gamePda,
                    player: playerDuplicate.publicKey,
                    mint: provider.wallet.publicKey,
                    playerTokenAccount: provider.wallet.publicKey,
                } as any)
                .signers([playerDuplicate])
                .rpc();
            expect.fail("Should have failed with AlreadyJoined");
        } catch (err) {
            expect((err as Error).message).to.contain("AlreadyJoined");
        }
    });

    it("Only host can start the game", async () => {
        const nonHost = anchor.web3.Keypair.generate();
        const airdropSig = await provider.connection.requestAirdrop(nonHost.publicKey, anchor.web3.LAMPORTS_PER_SOL);
        await provider.connection.confirmTransaction(airdropSig);
        const seed = new Array(6).fill(ZERO_SEED);

        try {
            await program.methods
                .startGame(seed as any)
                .accounts({
                    game: gamePda,
                    host: nonHost.publicKey,
                })
                .signers([nonHost])
                .rpc();
            expect.fail("Should have failed with NotHost");
        } catch (err) {
            expect((err as Error).message).to.contain("NotHost");
        }
    });

    it("Joins Charlie and Dave before starting", async () => {
        const sig3 = await provider.connection.requestAirdrop(player3.publicKey, anchor.web3.LAMPORTS_PER_SOL);
        await provider.connection.confirmTransaction(sig3);
        
        await program.methods
            .joinGame("Charlie", new anchor.BN(200_000_000))
            .accounts({
                game: gamePda,
                player: player3.publicKey,
                mint: provider.wallet.publicKey,
                playerTokenAccount: provider.wallet.publicKey,
            } as any)
            .signers([player3])
            .rpc();

        const sig4 = await provider.connection.requestAirdrop(player4.publicKey, 2 * anchor.web3.LAMPORTS_PER_SOL);
        await provider.connection.confirmTransaction(sig4);
        
        await program.methods
            .joinGame("Dave", new anchor.BN(200_000_000))
            .accounts({
                game: gamePda,
                player: player4.publicKey,
                mint: provider.wallet.publicKey,
                playerTokenAccount: provider.wallet.publicKey,
            } as any)
            .signers([player4])
            .rpc();
    });

    it("Host reveals server seed", async () => {
        await program.methods
            .revealSeed(serverSeed)
            .accounts({
                game: gamePda,
                host: provider.wallet.publicKey,
            })
            .rpc();

        const gameAccount = await program.account.game.fetch(gamePda);
        expect(Array.from(gameAccount.revealedSeed as number[])).to.deep.equal(serverSeed);
    });

    it("Commits client seeds and rejects mismatch", async () => {
        for (const [pubkey, seed] of seedBook.entries()) {
            const signer = signerBook.get(pubkey);
            const commitment = hashBytes(seed);
            if (!signer) continue;

            await program.methods
                .commitClientSeed(commitment)
                .accounts({
                    game: gamePda,
                    player: signer.publicKey,
                })
                .signers([signer])
                .rpc();
        }

        const seedsForStart = await buildClientSeeds();
        const badSeeds = seedsForStart.map((seed, idx) => (idx === 0 ? makeSeed(99) : seed));

        try {
            await program.methods
                .startGame(badSeeds as any)
                .accounts({
                    game: gamePda,
                    host: provider.wallet.publicKey,
                })
                .rpc();
            expect.fail("Should have failed with ClientSeedMismatch");
        } catch (err) {
            expect((err as Error).message).to.contain("ClientSeedMismatch");
        }
    });

    it("Starts the game and deals cards to active players", async () => {
        const seedsForStart = await buildClientSeeds();
        const finalSeed = await deriveFinalSeed(seedsForStart);
        const expectedDeck = lcgShuffle(finalSeed);

        await program.methods
            .startGame(seedsForStart as any)
            .accounts({
                game: gamePda,
                host: provider.wallet.publicKey,
            })
            .rpc();

        const gameAccountAfter = await program.account.game.fetch(gamePda);
        expect(gameAccountAfter.gameState).to.equal(1); // PreFlop

        const activePlayers = gameAccountAfter.players.filter((p: any) => p.status === 1);
        expect(gameAccountAfter.deckIndex).to.equal(activePlayers.length * 2);
        expect(Array.from(gameAccountAfter.deck)).to.deep.equal(expectedDeck);

        for (const player of gameAccountAfter.players) {
            if (player.status === 1) {
                expect(player.hand[0]).to.not.equal(255);
                expect(player.hand[1]).to.not.equal(255);
            }
        }
    });

    it("Handles Sit Out and Sit In", async () => {
        await program.methods
            .sitOut()
            .accounts({
                game: gamePda,
                player: player3.publicKey,
            })
            .signers([player3])
            .rpc();

        let state = await program.account.game.fetch(gamePda);
        let p3 = state.players.find((p: any) => p.authority.equals(player3.publicKey));
        expect(p3.status).to.equal(3); // SittingOut

        await program.methods
            .sitIn()
            .accounts({
                game: gamePda,
                player: player3.publicKey,
            })
            .signers([player3])
            .rpc();

        state = await program.account.game.fetch(gamePda);
        p3 = state.players.find((p: any) => p.authority.equals(player3.publicKey));
        expect(p3.status).to.equal(1); // Active
    });

    it("Allows cashing out (leave_game)", async () => {
        const balanceBefore = await provider.connection.getBalance(player4.publicKey);
        
        await program.methods
            .leaveGame()
            .accounts({
                game: gamePda,
                player: player4.publicKey,
                mint: provider.wallet.publicKey,
                playerTokenAccount: provider.wallet.publicKey,
                vault: provider.wallet.publicKey,
                vaultAuthority: provider.wallet.publicKey,
                tokenProgram: provider.wallet.publicKey,
            } as any)
            .signers([player4])
            .rpc();

        const balanceAfter = await provider.connection.getBalance(player4.publicKey);
        const gameAccount = await program.account.game.fetch(gamePda);
        const playerInList = gameAccount.players.find((p: any) => p.authority.toBase58() === player4.publicKey.toBase58());

        expect(playerInList).to.be.undefined; // Should be cleared
        expect(balanceAfter).to.be.above(balanceBefore); 
    });
});
