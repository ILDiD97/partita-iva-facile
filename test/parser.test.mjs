// Prova del lettore F24 su un modello inventato, costruito con la stessa
// geometria del modello ufficiale (posizioni misurate su un F24 vero).
import assert from 'node:assert/strict';
import { leggiPagina } from '../src/f24-parser.mjs';

const T = (s, x, y) => ({ s, x, y, w: s.length * 6 });
// importo stampato come nel modello: parte intera a sinistra della virgola, centesimi a destra
const imp = (n, xv, y) => {
  const [e, c] = n.toFixed(2).split('.');
  return [T(Number(e).toLocaleString('it-IT'), xv - 14 - e.length * 5, y), T(c, xv + 0.5, y), T(',', xv - 1.5, y + 2)];
};

const items = [
  T('CODICE FISCALE', 29, 117), ...'RSSMRA80A01H501U'.split('').map((c, i) => T(c, 119 + i * 14, 117)),
  T('DATI ANAGRAFICI', 29, 141), T('ROSSI', 119, 141), T('MARIO', 421, 141),
  T('SEZIONE ERARIO', 24, 225), T('codice tributo', 166, 237),
  T('1792', 168, 250), T('2025', 281, 250), ...imp(1234.56, 385.5, 250),
  T('1790', 168, 262), T('2026', 281, 262), ...imp(987.1, 385.5, 262),
  T('6099', 168, 274), T('2025', 281, 274), ...imp(150, 472.5, 274), // credito
  T('TOTALE', 260, 323),
  T('SEZIONE INPS', 24, 334), T('causale', 59, 342),
  T('1300', 25, 360), T('PXX', 59, 360), T('12345678', 112, 360), T('01/2025', 216, 360), T('12/2025', 269, 360), ...imp(2500, 385.5, 360),
  T('TOTALE', 260, 407),
  T('SEZIONE REGIONI', 24, 418),
  T('0 9', 25, 444), T('3801', 168, 444), T('2025', 281, 444), ...imp(321.4, 385.5, 444),
  T('TOTALE', 260, 491),
  T('SEZIONE IMU E ALTRI TRIBUTI LOCALI', 24, 502),
  T('F205', 25, 528), T('X', 116, 528), T('3844', 168, 528), T('2025', 281, 528), ...imp(88, 385.5, 528),
  T('TOTALE', 260, 575),
  T('SEZIONE ALTRI ENTI PREVIDENZIALI E ASSICURATIVI', 24, 586), T('TOTALE', 260, 646),
  T('SALDO FINALE', 330, 706), T('4.981', 520, 719), T('06', 561, 719),
  T('(Scadenza versamento: 30/06/2026 Versare utilizzando:Home banking)', 582, 634),
];

const m = leggiPagina(items);
assert.equal(m.codiceFiscale, 'RSSMRA80A01H501U');
assert.equal(m.cognome, 'ROSSI'); assert.equal(m.nome, 'MARIO');
assert.equal(m.scadenza, '2026-06-30');
assert.equal(m.righe.length, 6);
assert.deepEqual(m.righe.map(r => r.codice), ['1792', '1790', '6099', 'PXX', '3801', '3844']);
assert.equal(m.righe[0].debito, 1234.56);
assert.equal(m.righe[1].debito, 987.1);
assert.equal(m.righe[2].credito, 150); assert.equal(m.righe[2].debito, 0);
const inps = m.righe[3];
assert.equal(inps.ente, '1300'); assert.equal(inps.matricola, '12345678');
assert.equal(inps.rif, '01/2025'); assert.equal(inps.rifA, '12/2025'); assert.equal(inps.debito, 2500);
assert.equal(m.righe[4].ente, '09');
assert.equal(m.righe[5].ente, 'F205'); assert.equal(m.righe[5].imu.saldo, true);
assert.equal(m.saldoStampato, 4981.06);
const saldo = m.righe.reduce((s, r) => s + r.debito - r.credito, 0);
assert.equal(Math.round(saldo * 100) / 100, 4981.06);
console.log('OK: lettore F24 — 6 righe, 4 sezioni, credito, migliaia e saldo corretti');
