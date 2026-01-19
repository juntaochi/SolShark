import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { Program, AnchorProvider, Wallet, BN } from "@coral-xyz/anchor";
import * as crypto from "crypto";
import * as fs from "fs";

const idl = JSON.parse(
  fs.readFileSync("./target/idl/on_chain_poker.json", "utf-8")
);

const PROGRAM_ID = new PublicKey("K9CWF1m5J677Eu2DtJHpGL8yc8jvpoqwQXga53qH4hj");

async function sha256(data: Buffer): Promise<Buffer> {
  return Buffer.from(crypto.createHash("sha256").update(data).digest());
}

async function testEventSystem() {
  console.log("🧪 Testing PlayerCardsDealt Event System\n");

  const connection = new Connection("http://localhost:8899", "confirmed");

  const player1Keypair = Keypair.generate();
  const player2Keypair = Keypair.generate();

  console.log("💰 Airdropping SOL to test wallets...");
  await connection.requestAirdrop(player1Keypair.publicKey, 10e9);
  await connection.requestAirdrop(player2Keypair.publicKey, 10e9);
  await new Promise((resolve) => setTimeout(resolve, 2000));

  const wallet1 = new Wallet(player1Keypair);
  const wallet2 = new Wallet(player2Keypair);

  const provider = new AnchorProvider(connection, wallet1, {
    commitment: "confirmed",
  });
  const program = new Program(idl as any, provider);

  console.log("✅ Connected to localnet");
  console.log("   Player 1:", player1Keypair.publicKey.toBase58());
  console.log("   Player 2:", player2Keypair.publicKey.toBase58());
  console.log("   Program:", PROGRAM_ID.toBase58());
  console.log();

  const roomId = "TEST-001";
  const [gamePda] = PublicKey.findProgramAddressSync(
    [Buffer.from("game"), Buffer.from(roomId)],
    PROGRAM_ID
  );

  console.log("📝 Game PDA:", gamePda.toBase58());
  console.log();

  const serverSeed = Buffer.alloc(32, 1);
  const serverSeedHash = await sha256(serverSeed);

  console.log("🎮 Step 1: Initialize game...");
  await program.methods
    .initialize(roomId, Array.from(serverSeedHash), 0)
    .accounts({
      game: gamePda,
      signer: player1Keypair.publicKey,
      mint: player1Keypair.publicKey,
      systemProgram: SystemProgram.programId,
    })
    .rpc();
  console.log("✅ Game initialized\n");

  console.log("👤 Step 2: Player 1 joins...");
  await program.methods
    .joinGame("Player1", new BN(1000000000), null)
    .accounts({
      game: gamePda,
      player: player1Keypair.publicKey,
      mint: player1Keypair.publicKey,
      systemProgram: SystemProgram.programId,
    })
    .rpc();
  console.log("✅ Player 1 joined\n");

  console.log("👤 Step 3: Player 2 joins...");
  const provider2 = new AnchorProvider(connection, wallet2, {
    commitment: "confirmed",
  });
  const program2 = new Program(idl as any, provider2);

  await program2.methods
    .joinGame("Player2", new BN(1000000000), null)
    .accounts({
      game: gamePda,
      player: player2Keypair.publicKey,
      mint: player1Keypair.publicKey,
      systemProgram: SystemProgram.programId,
    })
    .rpc();
  console.log("✅ Player 2 joined\n");

  console.log("🔐 Step 4: Commit client seeds...");
  const clientSeed1 = crypto.randomBytes(32);
  const clientSeed2 = crypto.randomBytes(32);
  const clientHash1 = await sha256(clientSeed1);
  const clientHash2 = await sha256(clientSeed2);

  await program.methods
    .commitClientSeed(Array.from(clientHash1))
    .accounts({
      game: gamePda,
      player: player1Keypair.publicKey,
    })
    .rpc();

  await program2.methods
    .commitClientSeed(Array.from(clientHash2))
    .accounts({
      game: gamePda,
      player: player2Keypair.publicKey,
    })
    .rpc();
  console.log("✅ Both players committed seeds\n");

  console.log("🔓 Step 5: Reveal server seed...");
  await program.methods
    .revealSeed(Array.from(serverSeed))
    .accounts({
      game: gamePda,
      host: player1Keypair.publicKey,
    })
    .rpc();
  console.log("✅ Server seed revealed\n");

  console.log("🎲 Step 6: Start game and listen for events...");

  const eventsReceived: any[] = [];

  const listener = program.addEventListener(
    "playerCardsDealt",
    (event: any, slot: number) => {
      console.log("   🎉 Event received!");
      console.log("      Game:", event.game.toBase58());
      console.log("      Player:", event.player.toBase58());
      console.log("      Card 1:", event.card1);
      console.log("      Card 2:", event.card2);
      console.log(
        "      Salt:",
        Buffer.from(event.salt).toString("hex").substring(0, 16) + "..."
      );
      console.log("      Slot:", slot);
      console.log();
      eventsReceived.push(event);
    }
  );

  console.log("   Event listener registered");
  console.log("   Sending startGame transaction...\n");

  const clientSeeds = [
    Array.from(clientSeed1),
    Array.from(clientSeed2),
    Array(32).fill(0),
    Array(32).fill(0),
    Array(32).fill(0),
    Array(32).fill(0),
  ];

  await program.methods
    .startGame(clientSeeds)
    .accounts({
      game: gamePda,
      host: player1Keypair.publicKey,
    })
    .rpc();

  console.log("   ⏳ Waiting for events (5 seconds)...\n");
  await new Promise((resolve) => setTimeout(resolve, 5000));

  program.removeEventListener(listener);

  console.log("📊 Test Results:");
  console.log("   Events received:", eventsReceived.length);

  if (eventsReceived.length === 2) {
    console.log("   ✅ SUCCESS: Received events for both players!");

    const player1Event = eventsReceived.find((e) =>
      e.player.equals(player1Keypair.publicKey)
    );
    const player2Event = eventsReceived.find((e) =>
      e.player.equals(player2Keypair.publicKey)
    );

    if (player1Event && player2Event) {
      console.log("   ✅ Both events contain valid data");
      console.log(
        "   ✅ Player 1 cards:",
        player1Event.card1,
        player1Event.card2
      );
      console.log(
        "   ✅ Player 2 cards:",
        player2Event.card1,
        player2Event.card2
      );

      if (
        player1Event.card1 >= 0 &&
        player1Event.card1 < 52 &&
        player1Event.card2 >= 0 &&
        player1Event.card2 < 52 &&
        player1Event.salt.length === 8
      ) {
        console.log("   ✅ Card values are valid (0-51)");
        console.log("   ✅ Salt is correct length (8 bytes)");
      } else {
        console.log("   ❌ FAIL: Invalid card or salt data");
      }
    } else {
      console.log("   ❌ FAIL: Missing events for some players");
    }
  } else if (eventsReceived.length === 0) {
    console.log("   ❌ FAIL: No events received");
    console.log("   This means the event emission is not working");
  } else {
    console.log("   ⚠️  WARNING: Unexpected number of events");
  }

  console.log("\n🏁 Test complete!");
}

testEventSystem().catch(console.error);
