// Collegamento alla tua IA locale (Ollama, http://127.0.0.1:11434): niente lascia il computer.
// Riscrive i messaggi pronti in modo più naturale e adattato all'annuncio, senza inventare nulla,
// e dà un voto agli annunci trovati per dire quanto sono adatti a un freelance con Partita IVA.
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

// chiede una risposta JSON con lo schema dato; riprova senza "think" per i modelli che non lo conoscono
async function chiediJson(corpo, ms) {
  corpo = { stream: false, think: false, ...corpo };
  let r;
  try { r = await chiama('/api/chat', corpo, ms); }
  catch (e) {
    if (!/think/i.test(e.message)) throw e;
    delete corpo.think; r = await chiama('/api/chat', corpo, ms);
  }
  return JSON.parse((r.message?.content || '').replace(/^```(json)?|```$/g, '').trim());
}

const TIPI = ['freelance', 'contratto', 'dipendente', 'non_lavoro', 'non_chiaro'];
const ISTRUZIONI_VOTO = `Valuti annunci di lavoro per un game developer freelance con Partita IVA in Italia, che lavora da remoto.
Profilo: %PROFILO%
Per l'annuncio che ti do rispondi con:
- tipo: "freelance" (progetto o lavoro a ore pagato a un freelance), "contratto" (collaborazione a tempo come contractor, fattura possibile), "dipendente" (assunzione, anche part-time, con busta paga), "non_lavoro" (non è un'offerta pagata: chi offre i propri servizi, progetti gratis o a percentuale, notizie, corsi), "non_chiaro".
  Se TIPO DICHIARATO è "Full Time", "Part Time" o simile, il tipo è "dipendente", a meno che il testo dica esplicitamente che accettano freelance o contractor. Se è "Contractor" o "Freelance", usa "contratto" o "freelance".
- voto da 0 a 100: quanto conviene rispondere. Alto se chiede Unity o Unreal Engine, è pagato, accetta freelance o contractor e si può fare dall'Italia. Basso se è un'assunzione da dipendente, se è riservato ad altri paesi o richiede presenza in sede fuori Italia, se chiede competenze lontane dal profilo (solo arte, audio, test, data science), se non è pagato.
- paga: il compenso scritto nell'annuncio (es. "$40/h", "3000 EUR"), oppure stringa vuota se non c'è. Non inventarlo.
- motivo: una frase breve in italiano sul perché del voto.
Rispondi solo con il JSON richiesto.`;

async function valuta({ modello, annuncio, profilo }) {
  if (!(await assicuraAcceso())) return { errore: 'Ollama non risponde: avvialo e riprova.' };
  const a = annuncio;
  const j = await chiediJson({
    model: modello,
    format: {
      type: 'object', required: ['tipo', 'voto', 'paga', 'motivo'],
      properties: { tipo: { type: 'string', enum: TIPI }, voto: { type: 'integer' }, paga: { type: 'string' }, motivo: { type: 'string' } },
    },
    options: { temperature: 0.1, num_ctx: 4096 },
    messages: [
      { role: 'system', content: ISTRUZIONI_VOTO.replace('%PROFILO%', profilo || 'Unity e Unreal Engine, C# e C++') },
      { role: 'user', content: `SITO: ${a.fonte}\nTIPO DICHIARATO: ${a.tipo || '-'}\nPAESI AMMESSI: ${a.paesi?.join(', ') || '-'}\nTITOLO: ${a.titolo}\n\n${String(a.testo).slice(0, 2500)}` },
    ],
  }, 120000);
  return {
    voto: Math.max(0, Math.min(100, Math.round(+j.voto) || 0)),
    tipo: TIPI.includes(j.tipo) ? j.tipo : 'non_chiaro',
    paga: String(j.paga || '').trim().slice(0, 60), motivo: String(j.motivo || '').trim().slice(0, 200),
  };
}

const ISTRUZIONI_PREPARA = `Prepari la risposta di un game developer freelance a un annuncio di lavoro. Ti do l'annuncio e la lettera che invierà.
Rispondi con:
- lingua: "it" se l'annuncio è scritto in italiano, altrimenti "en".
- ruolo: il ruolo cercato, breve, nella lingua dell'annuncio (es. "Unreal Engine Developer"). Se non è chiaro: "game developer".
- studio: il nome dello studio o dell'azienda che cerca, o stringa vuota se non c'è.
- nome: il nome proprio della persona da salutare SOLO se l'annuncio è firmato da una persona con nome e cognome chiari, altrimenti stringa vuota.
- frase: UNA frase (massimo 30 parole) nella lingua scelta, in prima persona, che collega 1-2 richieste concrete dell'annuncio a esperienze che sono GIÀ nella lettera. Non inventare progetti, clienti, anni o competenze che non ci sono. Niente saluti, niente frasi fatte.
Rispondi solo con il JSON richiesto.`;

async function prepara({ modello, annuncio, lettera }) {
  if (!(await assicuraAcceso())) return { errore: 'Ollama non risponde.' };
  const a = annuncio;
  const j = await chiediJson({
    model: modello,
    format: {
      type: 'object', required: ['lingua', 'ruolo', 'studio', 'nome', 'frase'],
      properties: { lingua: { type: 'string', enum: ['it', 'en'] }, ruolo: { type: 'string' }, studio: { type: 'string' }, nome: { type: 'string' }, frase: { type: 'string' } },
    },
    options: { temperature: 0.6, num_ctx: 8192 },
    messages: [
      { role: 'system', content: ISTRUZIONI_PREPARA },
      { role: 'user', content: `LETTERA:\n${String(lettera).slice(0, 3000)}\n\nANNUNCIO (${a.fonte}):\n${a.titolo}\n${String(a.testo).slice(0, 2500)}` },
    ],
  }, 120000);
  const pulito = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  return { lingua: j.lingua === 'it' ? 'it' : 'en', ruolo: pulito(j.ruolo, 80), studio: pulito(j.studio, 60), nome: pulito(j.nome, 30).split(' ')[0], frase: pulito(j.frase, 260) };
}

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

module.exports = { modelli, riscrivi, valuta, prepara };
