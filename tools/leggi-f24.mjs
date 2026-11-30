// Uso: node tools/leggi-f24.mjs percorso/del/file.pdf
// Stampa quello che l'app legge dal PDF (utile per controllare il lettore).
import fs from 'node:fs';
import { leggiF24 } from '../src/f24-parser.mjs';

const file = process.argv[2];
if (!file) { console.error('Indica il percorso di un F24 in PDF.'); process.exit(1); }
console.log(JSON.stringify(await leggiF24(fs.readFileSync(file)), null, 2));
