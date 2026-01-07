
const { PublicKey } = require('@solana/web3.js');

const PROGRAM_ID = new PublicKey('K9CWF1m5J677Eu2DtJHpGL8yc8jvpoqwQXga53qH4hj');
const dealer = new PublicKey('5QMecjCoscMFeQPxwTYFqSZ9tjpAQa2UQY2bwtZZugeC');

const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from('game'), dealer.toBuffer()],
    PROGRAM_ID
);

console.log('Dealer:', dealer.toBase58());
console.log('PDA:', pda.toBase58());
