// Invii automatici: email dal tuo Gmail (password per le app di Google) e messaggi privati su Mastodon.
// Le credenziali le inserisci tu nell'app: sono cifrate con il sistema di Windows (safeStorage) e non lasciano il computer.
const { app, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const file = () => path.join(app.getPath('userData'), 'account.json');
function leggi() {
  try {
    const j = JSON.parse(fs.readFileSync(file(), 'utf8'));
    for (const k of ['gmailPassword', 'mastodonToken']) if (j[k]) j[k] = safeStorage.decryptString(Buffer.from(j[k], 'base64'));
    return j;
  } catch (_) { return {}; }
}
function salva(dati) {
  if (!safeStorage.isEncryptionAvailable()) return { errore: 'Il sistema non permette di cifrare le password su questo computer.' };
  const vecchio = leggi(), j = { ...vecchio };
  for (const k of ['gmail', 'mastodonServer', 'cvEn', 'cvIt']) if (k in dati) j[k] = String(dati[k] || '').trim();
  // le password vuote nel modulo vogliono dire "non cambiarla"
  for (const k of ['gmailPassword', 'mastodonToken']) if (dati[k]) j[k] = String(dati[k]).replace(/\s+/g, '');
  if (dati.togli) for (const k of dati.togli) delete j[k];
  j.mastodonServer = (j.mastodonServer || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const disco = { ...j };
  for (const k of ['gmailPassword', 'mastodonToken']) if (j[k]) disco[k] = safeStorage.encryptString(j[k]).toString('base64');
  fs.writeFileSync(file(), JSON.stringify(disco));
  return stato();
}
// cosa è configurato, senza mai restituire le password
function stato() {
  const j = leggi();
  return { gmail: j.gmail || '', gmailPronto: !!(j.gmail && j.gmailPassword), mastodonServer: j.mastodonServer || '',
    mastodonPronto: !!(j.mastodonServer && j.mastodonToken), cvEn: j.cvEn || '', cvIt: j.cvIt || '' };
}

const trasporto = j => require('nodemailer').createTransport({
  host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: j.gmail, pass: j.gmailPassword },
});

async function provaGmail() {
  const j = leggi();
  if (!j.gmail || !j.gmailPassword) return { errore: 'Inserisci prima indirizzo Gmail e password per le app.' };
  try { await trasporto(j).verify(); return { ok: true }; }
  catch (e) { return { errore: /535|Username and Password/i.test(e.message) ? 'Gmail rifiuta indirizzo o password per le app: controllali.' : e.message }; }
}

async function inviaEmail({ a, oggetto, testo, lingua }) {
  const j = leggi();
  if (!j.gmail || !j.gmailPassword) return { errore: 'Gmail non collegato' };
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(a)) return { errore: 'Indirizzo non valido' };
  const cv = lingua === 'it' ? j.cvIt || j.cvEn : j.cvEn || j.cvIt;
  const allegati = cv && fs.existsSync(cv) ? [{ filename: path.basename(cv), path: cv }] : [];
  try {
    const r = await trasporto(j).sendMail({ from: j.gmail, to: a, subject: oggetto, text: testo, attachments: allegati });
    return { ok: true, id: r.messageId, allegato: allegati[0]?.filename || '' };
  } catch (e) { return { errore: e.message }; }
}

async function chiamaMastodon(j, percorso, corpo) {
  const r = await fetch(`https://${j.mastodonServer}${percorso}`, {
    method: corpo ? 'POST' : 'GET', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${j.mastodonToken}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(t.error || `HTTP ${r.status}`);
  return t;
}
async function provaMastodon() {
  const j = leggi();
  if (!j.mastodonServer || !j.mastodonToken) return { errore: 'Inserisci prima server e token.' };
  try { const me = await chiamaMastodon(j, '/api/v1/accounts/verify_credentials'); return { ok: true, utente: me.acct }; }
  catch (e) { return { errore: e.message }; }
}
// messaggio privato: un post visibile solo alla persona menzionata
async function inviaMastodon({ handle, testo }) {
  const j = leggi();
  if (!j.mastodonServer || !j.mastodonToken) return { errore: 'Mastodon non collegato' };
  if (!/^[\w.-]+@[\w.-]+\.[a-z]{2,}$/i.test(handle)) return { errore: 'Autore non valido' };
  try {
    const r = await chiamaMastodon(j, '/api/v1/statuses', { status: `@${handle} ${testo}`, visibility: 'direct' });
    return { ok: true, url: r.url };
  } catch (e) { return { errore: e.message }; }
}

module.exports = { salva, stato, provaGmail, inviaEmail, provaMastodon, inviaMastodon };
