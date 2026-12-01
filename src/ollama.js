// Collegamento alla tua IA locale (Ollama, http://127.0.0.1:11434): niente lascia il computer.
// Riscrive i messaggi pronti in modo più naturale e adattato all'annuncio, senza inventare nulla.
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const BASE = 'http://127.0.0.1:11434';

async function chiama(percorso, corpo, ms = 8000) {
  const r = await fetch(BASE + percorso, {
    method: corpo ? 'POST' : 'GET', signal: AbortSignal.timeout(ms),
    headers: corpo ? { 'Content-Type': 'application/json' } : undefined, body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const t = await r.text();
  if (!r.ok) throw new Error((() => { try { return JSON.parse(t).error; } catch (_) { return `HTTP ${r.status}`; } })());
  return JSON.parse(t);
}

// Se Ollama è installato ma spento, lo avvia (come farebbe l'icona nel menu Start)
let avviato = false;
async function assicuraAcceso() {
  try { await chiama('/api/version', null, 2500); return true; } catch (_) {}
  const exe = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe');
  if (avviato || !fs.existsSync(exe)) return false;
  avviato = true;
  spawn(exe, ['serve'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 500));
    try { await chiama('/api/version', null, 1500); return true; } catch (_) {}
  }
  return false;
}

async function modelli() {
  if (!(await assicuraAcceso())) return { errore: 'Ollama non risponde: installalo da ollama.com o avvialo.' };
  const r = await chiama('/api/tags');
  // i modelli "embedding" non scrivono testo
  const nomi = (r.models || []).map(m => m.name).filter(n => !/embed|bge-|minilm/i.test(n));
  return { modelli: nomi };
}

const ISTRUZIONI = `Sei l'assistente di un game developer freelance (Unity e Unreal Engine). Riscrivi la bozza di messaggio che ti do, in italiano e in inglese, perché suoni naturale, scritta da una persona e non da un modello.
Regole:
- Mantieni TUTTI i fatti: nomi, studio, titolo dell'annuncio, date, importi, link, email e la firma finale identica.
- Non inventare esperienze, clienti, numeri o competenze che non sono nella bozza o nel profilo.
- Se c'è il testo dell'annuncio, collega in una frase la proposta a 1-2 cose concrete che chiede (senza copiarlo).
- Lunghezza simile alla bozza o più breve. Niente parti da completare, niente parentesi quadre, niente emoji, niente oggetto.
- Il testo italiano usa il "tu" come la bozza. Il testo inglese è professionale ma cordiale.
- Le due versioni dicono le stesse cose.
Rispondi solo con il JSON richiesto.`;

async function riscrivi({ modello, it, en, contesto }) {
  if (!(await assicuraAcceso())) return { errore: 'Ollama non risponde: avvialo e riprova.' };
  const corpo = {
    model: modello, stream: false, think: false,
    format: { type: 'object', properties: { it: { type: 'string' }, en: { type: 'string' } }, required: ['it', 'en'] },
    options: { temperature: 0.9, num_ctx: 8192 },
    messages: [
      { role: 'system', content: ISTRUZIONI },
      { role: 'user', content: `${contesto ? `CONTESTO (contatto e annuncio):\n${contesto}\n\n` : ''}BOZZA ITALIANA:\n${it}\n\nBOZZA INGLESE:\n${en}` },
    ],
  };
  let r;
  try { r = await chiama('/api/chat', corpo, 240000); }
  catch (e) {
    if (!/think/i.test(e.message)) throw e;
    delete corpo.think; r = await chiama('/api/chat', corpo, 240000); // modelli che non conoscono l'opzione "think"
  }
  const testo = (r.message?.content || '').replace(/^```(json)?|```$/g, '').trim();
  const j = JSON.parse(testo);
  if (!j.it || !j.en) throw new Error('risposta incompleta');
  return { it: String(j.it).trim(), en: String(j.en).trim() };
}

module.exports = { modelli, riscrivi };
