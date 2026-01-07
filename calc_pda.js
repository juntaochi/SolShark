const { PublicKey } = require('@solana/web3.js');

const WALLET = new PublicKey('EWsnCkxz83ZK6BeCGDq5KdHbVcRtdDRxtratko7KFARA');
const PROGRAM_ID = new PublicKey('K9CWF1m5J677Eu2DtJHpGL8yc8jvpoqwQXga53qH4hj');
const MINT = new PublicKey('So11111111111111111111111111111111111111112');
const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');

const [gamePda] = PublicKey.findProgramAddressSync(
    [Buffer.from('game'), WALLET.toBuffer()],
    PROGRAM_ID
);

const [ata] = PublicKey.findProgramAddressSync(
    [WALLET.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), MINT.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
);

const [vault] = PublicKey.findProgramAddressSync(
    [Buffer.from('vault'), gamePda.toBuffer(), MINT.toBuffer()],
    PROGRAM_ID
);

const [vaultAuth] = PublicKey.findProgramAddressSync(
    [Buffer.from('vault'), gamePda.toBuffer()],
    PROGRAM_ID
);

console.log('Wallet:', WALLET.toBase58());
console.log('Game PDA:', gamePda.toBase58());
console.log('Calculated ATA:', ata.toBase58());
console.log('Calculated Vault:', vault.toBase58());
console.log('Calculated Vault Auth:', vaultAuth.toBase58());
