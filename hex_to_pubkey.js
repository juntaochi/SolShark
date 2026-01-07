
const { PublicKey } = require('@solana/web3.js');
const hex = 'c8cf309dd19f452580e11f1367da68c3cec7e9c5a8edb9f0b83a76c86a51b2cd';
const bytes = Buffer.from(hex, 'hex');
const dealer = new PublicKey(bytes);
console.log('Dealer:', dealer.toBase58());
