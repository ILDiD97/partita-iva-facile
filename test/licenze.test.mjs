// Prova l'archivio delle licenze su un file temporaneo.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import licenze from '../src/licenze.js';

const cartella = fs.mkdtempSync(path.join(os.tmpdir(), 'licenze-'));
const file = path.join(cartella, 'licenze.json');
try {
  const a = licenze.apri(file);
  assert.throws(() => a.salva({ cliente: 'Rossi', app: 'x' }), /Scegli l'app/);
  a.aggiungiApp({ nome: 'App di Prova' });
  assert.throws(() => a.aggiungiApp({ nome: 'app di prova' }), /c'è già/);
  const app = 'app-di-prova';

  let l = a.salva({ cliente: 'Rossi', app, maxPc: 1 }).licenze[0];
  assert.match(l.chiave, /^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/);
  const v = (altro = {}) => a.verifica({ chiave: l.chiave, app, ...altro });

  // chiave: accettata anche minuscola e senza trattini, rifiutata se vuota, sbagliata o di un'altra app
  assert.deepEqual(v(), { ok: true, cliente: 'Rossi', app, versione: null });
  assert.equal(v({ chiave: l.chiave.toLowerCase().replaceAll('-', ' ') }).ok, true);
  for (const chiave of ['', '---', 'AAAAA-AAAAA-AAAAA-AAAAA', undefined]) assert.equal(v({ chiave }).ok, false);
  assert.equal(v({ app: 'altra' }).ok, false);

  // versioni: quella di prova arriva solo alle licenze di prova, e 1.10 viene dopo 1.9
  a.pubblica({ app, versione: '1.9.0', per: 'tutti' });
  a.pubblica({ app, versione: '1.10.0', per: 'prova' });
  assert.equal(v().versione, '1.9.0');
  a.salva({ id: l.id, cliente: 'Rossi', app, maxPc: 1, canale: 'prova' });
  assert.equal(v().versione, '1.10.0');
  a.salva({ id: l.id, cliente: 'Rossi', app, maxPc: 1 });
  a.pubblica({ app, versione: '1.10.0', per: 'tutti' });
  assert.equal(v().versione, '1.10.0');
  assert.equal(a.dati().versioni.length, 2);
  a.ritira({ app, versione: '1.10.0' });
  assert.equal(v().versione, '1.9.0');
  assert.throws(() => a.pubblica({ app, versione: '1.2' }), /1\.2\.3/);

  // PC: il secondo è rifiutato finché non si libera il primo
  assert.equal(v({ pc: 'A', nomePc: 'Ufficio', versione: '1.0.0' }).ok, true);
  assert.equal(v({ pc: 'A', nomePc: 'Ufficio', versione: '1.9.0' }).ok, true);
  assert.match(v({ pc: 'B' }).motivo, /1 PC/);
  assert.equal(a.dati().licenze[0].pc.length, 1);
  assert.equal(a.dati().licenze[0].pc[0].versione, '1.9.0');
  a.togliPc({ id: l.id, pc: 'A' });
  assert.equal(v({ pc: 'B' }).ok, true);

  // sospesa, riattivata, scaduta; la chiave non cambia mai
  a.stato({ id: l.id, stato: 'sospesa' });
  assert.match(v().motivo, /sospesa/);
  a.stato({ id: l.id, stato: 'attiva' });
  assert.equal(v().ok, true);
  a.salva({ id: l.id, cliente: 'Rossi', app, scadenza: '2020-01-01' });
  assert.match(v().motivo, /scaduta/);
  assert.equal(a.dati().licenze[0].chiave, l.chiave);

  // eliminazioni
  assert.throws(() => a.eliminaApp({ id: app }), /licenze/);
  a.elimina({ id: l.id });
  assert.equal(v().ok, false);
  assert.equal(a.eliminaApp({ id: app }).versioni.length, 0);

  // archivio rovinato: errore chiaro, il file non viene sovrascritto
  fs.writeFileSync(file, '{rotto');
  assert.throws(() => a.aggiungiApp({ nome: 'Nuova' }), /rovinato/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{rotto');
  console.log('OK licenze');
} finally { fs.rmSync(cartella, { recursive: true }); }
