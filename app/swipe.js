/* Swipe: una carta per annuncio. A sinistra lo scarti, a destra parte la candidatura con il tuo preset:
   email da Gmail (indirizzo nell'annuncio o trovato sul sito dello studio), messaggio privato su Mastodon,
   oppure, se non c'è un contatto, finisce nella lista "da inviare a mano". Hai 10 secondi per annullare. */
const ATTESA = 10; // secondi per annullare
const MAX_GIORNO = 20; // invii automatici al giorno: oltre, Gmail e Mastodon possono vederti come spam
const LIM_MASTODON = 490;

const PRESET_STD = `=== EMAIL EN ===
Subject: {ruolo} – freelance game developer
{saluto}

I came across your post for {ruolo}{presso} and I'd love to help. I'm a freelance game developer: {cosa}.

{frase}

I work remotely as a contractor with my own VAT number, so I invoice you directly and there's no payroll on your side. {allegato}
More of my work: {sito}

Happy to jump on a short call, or to start with a small paid test task.

Best regards,
{firma}

=== EMAIL IT ===
Oggetto: {ruolo} – game developer freelance
{saluto}

ho visto il vostro annuncio per {ruolo}{presso} e mi piacerebbe darvi una mano. Sono un game developer freelance: {cosa}.

{frase}

Lavoro da remoto con Partita IVA: fatturo direttamente, senza costi di assunzione per voi. {allegato}
Altri miei lavori: {sito}

Se vi va ci sentiamo per una chiamata veloce, oppure posso partire da un piccolo test retribuito.

Un saluto,
{firma}

=== BREVE EN ===
Hi! I saw your post for {ruolo}. I'm a freelance game developer: {cosa}. {frase} I work as a contractor with my own VAT number. Portfolio: {sito} – happy to send my CV: {email}

=== BREVE IT ===
Ciao! Ho visto il tuo annuncio per {ruolo}. Sono un game developer freelance: {cosa}. {frase} Lavoro con Partita IVA. Portfolio: {sito} – ti mando volentieri il CV: {email}
`;

let sw = store.get('swipe', { uscite: [], contatti: {} });
sw.uscite ||= []; sw.contatti ||= {};
let account = {};
const salvaSw = () => {
  sw.uscite = sw.uscite.filter(u => Date.now() - u.quando < 90 * 864e5); // la cronologia degli invii serve contro i doppioni
  store.set('swipe', sw);
};

/* ---------- preset ---------- */
function sezioniPreset() {
  const t = store.get('preset', PRESET_STD), out = {};
  for (const [, tipo, lingua, corpo] of t.matchAll(/^===\s*(EMAIL|BREVE)\s+(EN|IT)\s*===\s*\n([\s\S]*?)(?=^===|$(?![\s\S]))/gm))
    out[`${tipo}_${lingua}`.toLowerCase()] = corpo.trim();
  return out;
}
// riempie i segnaposto; le righe corte che restano senza il loro dato (es. "Portfolio: {sito}") si tolgono
function riempi(modello, v) {
  return modello.split('\n').map(riga => {
    const vuoti = [...riga.matchAll(/\{(\w+)\}/g)].filter(([, k]) => !v[k]);
    const resto = riga.replace(/\{\w+\}/g, '').trim();
    if (vuoti.length && resto.length < 40) return null;
    return riga.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '').replace(/[ \t]{2,}/g, ' ').replace(/ ([.,;:])/g, '$1').trimEnd();
  }).filter(r => r !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
const italiano = a => ((a.titolo + ' ' + a.testo).match(/\b(il|della|delle|per|con|sviluppatore|cerchiamo|lavoro|sede|esperienza|azienda)\b/gi) || []).length >= 4;
const breveMastodon = a => a.fonte === 'Mastodon' && a.handle;

// pezzi del messaggio per un annuncio: con la IA se c'è, altrimenti dal titolo
const prepCache = {};
function prepara(a) {
  return prepCache[a.id] ??= (async () => {
    const [r0, s0] = a.titolo.split(' — ');
    const base = { lingua: italiano(a) ? 'it' : 'en', ruolo: s0 ? r0.trim() : '', studio: a.studio || s0?.trim() || '', nome: '', frase: '' };
    if (!window.api?.preparaIA || !store.get('oppIA', true)) return base;
    const modello = await modelloIA();
    if (!modello) return base;
    const p = sezioniPreset();
    const r = await window.api.preparaIA({ modello, annuncio: a, lettera: p.email_en || p.email_it || '' });
    if (r.errore) return base;
    return { ...base, ...Object.fromEntries(Object.entries(r).filter(([, x]) => x)), studio: r.studio || base.studio, ruolo: r.ruolo || base.ruolo };
  })();
}

function componi(a, p, canale) {
  const io = profilo(), L = p.lingua, sez = sezioniPreset();
  const cv = L === 'it' ? account.cvIt || account.cvEn : account.cvEn || account.cvIt;
  const v = {
    ruolo: p.ruolo || (L === 'it' ? 'questo ruolo' : 'this role'),
    presso: p.studio ? (L === 'it' ? ` presso ${p.studio}` : ` at ${p.studio}`) : '',
    saluto: L === 'it' ? (p.nome ? `Ciao ${p.nome},` : 'Buongiorno,') : (p.nome ? `Hi ${p.nome},` : 'Hi there,'),
    frase: p.frase, sito: io.sito, email: io.email, firma: firma(io), cosa: L === 'it' ? io.cosa : io.cosaEn,
    allegato: canale === 'email' && cv ? (L === 'it' ? 'In allegato trovi il mio CV.' : 'My CV is attached.') : '',
  };
  if (canale === 'mastodon') {
    const m = sez[`breve_${L}`] || sez.breve_en || '';
    let t = riempi(m, v);
    if (t.length + a.handle.length + 2 > LIM_MASTODON) t = riempi(m, { ...v, frase: '' }); // troppo lungo: via la frase su misura
    return { oggetto: '', testo: t.slice(0, LIM_MASTODON - a.handle.length - 2) };
  }
  const tutto = riempi(sez[`email_${L}`] || sez.email_en || '', v);
  const [prima, ...resto] = tutto.split('\n');
  const m = prima.match(/^(subject|oggetto)\s*:\s*(.+)$/i);
  return m ? { oggetto: m[2].trim(), testo: resto.join('\n').trim() } : { oggetto: v.ruolo, testo: tutto };
}

/* ---------- a chi scrivere ---------- */
const contattoCache = {};
function contatto(a) {
  if (sw.contatti[a.id] !== undefined) return Promise.resolve(sw.contatti[a.id]);
  return contattoCache[a.id] ??= (async () => {
    if (breveMastodon(a)) return { canale: 'mastodon', a: a.handle, origine: 'autore del post' };
    const r = window.api?.trovaContatto ? await window.api.trovaContatto(a) : null;
    const c = r && r.email ? { canale: 'email', a: r.email, origine: r.origine } : null;
    sw.contatti[a.id] = c; salvaSw();
    return c;
  })();
}
const giaScritto = dest => sw.uscite.find(u => u.stato === 'inviato' && u.a && u.a.toLowerCase() === dest.toLowerCase());
const inviatiOggi = () => sw.uscite.filter(u => u.stato === 'inviato' && new Date(u.quando).toDateString() === new Date().toDateString()).length;

/* ---------- mazzo ---------- */
const inCoda = id => sw.uscite.some(u => u.annuncio.id === id && ['attesa', 'invio', 'manuale'].includes(u.stato));
const mazzo = () => typeof filtrati === 'function' ? filtrati().filter(a => !inCoda(a.id)) : [];
let ultimoScarto = null;

function descriviContatto(c, a) {
  if (c === undefined) return '<span class="muted">Cerco a chi scrivere…</span>';
  if (!c) return `<span class="tag no">Nessun contatto trovato</span> andrà tra quelli da inviare a mano (dal sito di ${esc(a.fonte)})`;
  const pronto = c.canale === 'email' ? account.gmailPronto : account.mastodonPronto;
  const come = c.canale === 'email' ? `Email a <b>${esc(c.a)}</b>` : `Messaggio privato su Mastodon a <b>@${esc(c.a)}</b>`;
  return `${come} <span class="muted">· ${esc(c.origine)}</span>${pronto ? '' : ` <span class="tag no">collega ${c.canale === 'email' ? 'Gmail' : 'Mastodon'} nelle impostazioni, altrimenti va tra quelli a mano</span>`}`;
}

async function renderCarta() {
  const l = mazzo(), box = $('#swCarta');
  $('#swConta').textContent = l.length ? `${l.length} annunci da guardare` : '';
  if (!l.length) {
    box.innerHTML = `<div class="sw-vuota"><p><b>Hai visto tutti gli annunci.</b></p><p class="muted">L'app ne cerca di nuovi ogni 6 ore: li trovi qui appena arrivano.</p></div>`;
    return;
  }
  const a = l[0];
  box.innerHTML = `<div class="sw-carta" id="swTop" data-id="${esc(a.id)}">
      <div class="sw-timbro si">CANDIDATI</div><div class="sw-timbro no">SCARTA</div>
      <div class="top"><span class="tt">${votoHtml(a.ia)}${esc(a.titolo)}</span><span class="meta">${fa(a.data)}</span></div>
      ${motivoHtml(a.ia)}
      <div class="hint">${etichette(a)} ${esc(a.fonte)}${a.autore ? ' · ' + esc(a.autore) : ''} · <a href="${esc(a.url)}" target="_blank" rel="noopener">leggi l'annuncio</a></div>
      <div class="sw-testo">${esc(a.testo)}</div>
      <div class="sw-dest" id="swDest">${descriviContatto(sw.contatti[a.id], a)}</div>
      <details class="sw-anteprima"><summary>Messaggio che partirà</summary><pre id="swMsg" class="muted">Lo preparo…</pre></details>
    </div>`;
  trascinabile($('#swTop'), a);
  // prepara in anticipo contatto e messaggio di questa carta e della prossima
  const io = a.id;
  Promise.all([contatto(a), prepara(a)]).then(([c, p]) => {
    if ($('#swTop')?.dataset.id !== io) return;
    $('#swDest').innerHTML = descriviContatto(c, a);
    const m = componi(a, p, c?.canale || 'email');
    $('#swMsg').textContent = (m.oggetto ? `${p.lingua === 'it' ? 'Oggetto' : 'Subject'}: ${m.oggetto}\n\n` : '') + m.testo;
  });
  if (l[1]) { contatto(l[1]); prepara(l[1]); }
}

function trascinabile(el, a) {
  let x0 = null, dx = 0;
  el.onpointerdown = e => { if (e.target.closest('a,summary,pre,details[open]')) return; x0 = e.clientX; dx = 0; el.setPointerCapture(e.pointerId); el.classList.add('presa'); };
  el.onpointermove = e => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    el.style.transform = `translateX(${dx}px) rotate(${dx / 25}deg)`;
    el.querySelector('.si').style.opacity = Math.max(0, Math.min(1, dx / 120));
    el.querySelector('.no').style.opacity = Math.max(0, Math.min(1, -dx / 120));
  };
  el.onpointerup = el.onpointercancel = () => {
    if (x0 === null) return;
    x0 = null; el.classList.remove('presa');
    if (Math.abs(dx) > 120) decidi(a, dx > 0);
    else { el.style.transform = ''; el.querySelectorAll('.sw-timbro').forEach(t => t.style.opacity = 0); }
  };
}

// la decisione vale subito; l'animazione è solo grafica e intanto altri clic non contano
// (così un doppio clic non decide anche la carta dopo, che non hai ancora visto)
let animando = false;
function decidi(a, si) {
  if (animando) return;
  if (si) candidatura(a);
  else { opp.visti[a.id] = 'scartato'; ultimoScarto = a.id; salvaOpp(); aggiornaBadge(); }
  $('#swIndietro').disabled = !ultimoScarto;
  const el = $('#swTop');
  if (!el) return renderCarta();
  animando = true;
  el.style.transition = 'transform .25s ease-in, opacity .25s';
  el.style.transform = `translateX(${si ? 700 : -700}px) rotate(${si ? 25 : -25}deg)`; el.style.opacity = 0;
  setTimeout(() => { animando = false; renderCarta(); }, 220);
}

/* ---------- invio ---------- */
function candidatura(a) {
  // mai due candidature per lo stesso annuncio (doppio clic, swipe e pulsante insieme)
  if (inCoda(a.id) || sw.uscite.some(u => u.annuncio.id === a.id && u.stato === 'inviato')) return;
  const u = { id: nuovoId(), annuncio: a, stato: 'attesa', scade: Date.now() + ATTESA * 1000, quando: Date.now() };
  sw.uscite.unshift(u); salvaSw(); renderUscite();
  lavora(u);
}

async function lavora(u) {
  const a = u.annuncio;
  try {
    const [c, p] = await Promise.all([contatto(a), prepara(a)]);
    const attesa = u.scade - Date.now();
    if (attesa > 0) await new Promise(r => setTimeout(r, attesa));
    if (u.stato !== 'attesa') return; // annullato
    // un invio alla volta: così il controllo "gli hai già scritto" vede anche quello appena partito
    const mio = turno.then(() => invia(u, c, p));
    turno = mio.catch(() => {});
    await mio;
  } catch (e) {
    u.stato = 'manuale'; u.perche = 'errore: ' + e.message;
  } finally {
    salvaSw(); renderUscite(); renderCarta();
  }
}
let turno = Promise.resolve();

async function invia(u, c, p) {
  const a = u.annuncio;
  if (u.stato !== 'attesa') return;
  const pronto = c && (c.canale === 'email' ? account.gmailPronto : account.mastodonPronto);
  const msg = componi(a, p, c?.canale || 'email');
  Object.assign(u, { oggetto: msg.oggetto, testo: msg.testo, lingua: p.lingua, a: c?.a || '', canale: c?.canale || '', origine: c?.origine || '' });
  const prima = c && giaScritto(c.a);
  if (!pronto || prima || inviatiOggi() >= MAX_GIORNO) {
    u.stato = 'manuale';
    u.perche = !c ? 'nessun contatto trovato' : prima ? `gli hai già scritto il ${new Date(prima.quando).toLocaleDateString('it-IT')}`
      : !pronto ? `${c.canale === 'email' ? 'Gmail' : 'Mastodon'} non collegato` : `raggiunto il limite di ${MAX_GIORNO} invii automatici al giorno`;
    return;
  }
  u.stato = 'invio'; renderUscite();
  const r = c.canale === 'email'
    ? await window.api.inviaEmail({ a: c.a, oggetto: msg.oggetto, testo: msg.testo, lingua: p.lingua })
    : await window.api.inviaMastodon({ handle: c.a, testo: msg.testo });
  if (r.errore) { u.stato = 'manuale'; u.perche = 'invio non riuscito: ' + r.errore; return; }
  u.stato = 'inviato'; u.quando = Date.now(); u.allegato = r.allegato || '';
  registraCliente(u, p);
  toast(`Candidatura inviata${c.canale === 'email' ? ' a ' + c.a : ' su Mastodon'}`);
}

// la candidatura diventa un contatto "Contattato" con un promemoria fra 5 giorni
function registraCliente(u, p) {
  const a = u.annuncio;
  clienti.push({
    id: nuovoId(), creato: new Date().toISOString(), nome: p?.nome || a.autore || a.fonte,
    azienda: p?.studio || a.studio || '', autoreAnnuncio: a.autore || a.fonte, canale: a.fonte,
    stato: 'contattato', link: u.canale === 'email' ? u.a : a.url, valore: '',
    azione: 'Ricontattare se non ha risposto', prossima: traGiorni(5),
    note: `${u.canale === 'email' ? 'Email a ' + u.a : u.canale === 'mastodon' ? 'Messaggio Mastodon a @' + u.a : 'Inviato a mano'} il ${new Date().toLocaleDateString('it-IT')}${u.allegato ? ' (CV allegato)' : ''}\n\n${u.oggetto ? u.oggetto + '\n\n' : ''}${u.testo}\n\n---\n${a.titolo}\n${a.url}`.slice(0, 4000),
  });
  opp.visti[a.id] = 'aggiunto';
  salvaClienti(); salvaOpp(); renderClienti(); aggiornaBadge();
}

const STATO_U = { attesa: 'parte fra', invio: 'invio in corso…', inviato: 'inviato', annullato: 'annullato' };
function renderUscite() {
  const att = sw.uscite.filter(u => ['attesa', 'invio'].includes(u.stato) || (u.stato === 'inviato' && Date.now() - u.quando < 3600e3));
  $('#swUscite').innerHTML = att.map(u => `<div class="sw-riga ${u.stato}">
      <span>${u.stato === 'attesa' ? `<b>${Math.max(0, Math.ceil((u.scade - Date.now()) / 1000))}s</b>` : u.stato === 'inviato' ? '✓' : '…'}</span>
      <span class="tt">${esc(u.annuncio.titolo)}${u.a ? ` <span class="muted">→ ${esc(u.a)}</span>` : ''}</span>
      ${u.stato === 'attesa' ? `<button class="btn ghost small" data-annulla="${u.id}">Annulla</button>` : `<span class="muted">${STATO_U[u.stato]}</span>`}
    </div>`).join('');
  $('#swUscite').querySelectorAll('[data-annulla]').forEach(b => b.onclick = () => {
    const u = sw.uscite.find(x => x.id === b.dataset.annulla);
    if (u?.stato !== 'attesa') return;
    u.stato = 'annullato'; sw.uscite = sw.uscite.filter(x => x !== u); salvaSw(); renderUscite(); renderCarta();
    toast('Annullato: l\'annuncio è tornato nel mazzo');
  });

  const man = sw.uscite.filter(u => u.stato === 'manuale');
  $('#swManualiBox').hidden = !man.length;
  $('#swManuali').innerHTML = man.map(u => `<div class="sw-man" data-id="${u.id}">
      <div class="top"><span class="tt">${esc(u.annuncio.titolo)}</span><span class="meta">${esc(u.annuncio.fonte)}</span></div>
      <div class="hint">Non inviato in automatico: ${esc(u.perche || '')}${u.a ? ` · contatto: ${esc(u.a)}` : ''}</div>
      <div class="flex">
        <button class="btn small" data-copia>Copia e apri l'annuncio</button>
        <button class="btn ghost small" data-fatto>Fatto, l'ho inviato</button>
        ${u.a && u.canale === 'email' && account.gmailPronto ? '<button class="btn ghost small" data-riprova>Invia ora</button>' : ''}
        <button class="btn danger small" data-togli style="margin-left:auto">Togli</button>
      </div></div>`).join('');
  $('#swManuali').querySelectorAll('.sw-man').forEach(el => {
    const u = sw.uscite.find(x => x.id === el.dataset.id);
    el.querySelector('[data-copia]').onclick = async () => {
      await window.api?.copia((u.oggetto ? u.oggetto + '\n\n' : '') + u.testo);
      window.open(u.annuncio.url, '_blank'); toast('Messaggio copiato: incollalo nel modulo di candidatura');
    };
    el.querySelector('[data-fatto]').onclick = () => { u.stato = 'inviato'; u.canale ||= 'manuale'; u.quando = Date.now(); registraCliente(u, null); salvaSw(); renderUscite(); };
    el.querySelector('[data-togli]').onclick = () => { sw.uscite = sw.uscite.filter(x => x !== u); opp.visti[u.annuncio.id] = 'scartato'; salvaOpp(); salvaSw(); renderUscite(); };
    el.querySelector('[data-riprova]')?.addEventListener('click', () => { u.stato = 'attesa'; u.scade = Date.now(); delete u.perche; lavora(u); renderUscite(); });
  });
}
setInterval(() => { if (sw.uscite.some(u => u.stato === 'attesa')) renderUscite(); }, 500);

/* ---------- impostazioni ---------- */
async function caricaAccount() {
  if (!window.api?.account) { $('#swAccount').hidden = true; return; }
  account = await window.api.account();
  if (account.errore) account = {};
  $('#swGmail').value = account.gmail;
  $('#swGmailPw').placeholder = account.gmailPronto ? 'salvata (scrivi per cambiarla)' : '16 lettere';
  $('#swMastServer').value = account.mastodonServer;
  $('#swMastToken').placeholder = account.mastodonPronto ? 'salvato (scrivi per cambiarlo)' : 'token di accesso';
  $('#swCvEn').textContent = account.cvEn ? account.cvEn.split(/[\\/]/).pop() : 'nessuno';
  $('#swCvIt').textContent = account.cvIt ? account.cvIt.split(/[\\/]/).pop() : 'nessuno';
  $('#swStatoAcc').textContent = [account.gmailPronto ? `Gmail: ${account.gmail}` : 'Gmail non collegato', account.mastodonPronto ? `Mastodon: ${account.mastodonServer}` : 'Mastodon non collegato'].join(' · ');
}
async function salvaAcc(dati, msg) {
  const r = await window.api.salvaAccount(dati);
  if (r.errore) { toast(r.errore); return false; }
  $('#swGmailPw').value = ''; $('#swMastToken').value = '';
  await caricaAccount(); renderCarta(); if (msg) toast(msg); return true;
}
if (window.api?.account) {
  $('#swGmailSalva').onclick = async () => {
    if (!(await salvaAcc({ gmail: $('#swGmail').value, gmailPassword: $('#swGmailPw').value }))) return;
    const r = await window.api.provaGmail();
    toast(r.ok ? 'Gmail collegato: le candidature partiranno da qui' : r.errore);
  };
  $('#swMastSalva').onclick = async () => {
    if (!(await salvaAcc({ mastodonServer: $('#swMastServer').value, mastodonToken: $('#swMastToken').value }))) return;
    const r = await window.api.provaMastodon();
    toast(r.ok ? `Mastodon collegato come @${r.utente}` : r.errore);
  };
  $('#swScollega').onclick = () => salvaAcc({ togli: ['gmail', 'gmailPassword', 'mastodonServer', 'mastodonToken'] }, 'Account scollegati');
  for (const L of ['En', 'It']) $('#swCv' + L + 'Scegli').onclick = async () => { const f = await window.api.scegliCv(); if (f) salvaAcc({ ['cv' + L]: f }, 'CV salvato'); };
}
$('#swPreset').value = store.get('preset', PRESET_STD);
$('#swPreset').addEventListener('change', () => {
  const v = $('#swPreset').value;
  const s = ['EMAIL EN', 'EMAIL IT', 'BREVE EN', 'BREVE IT'].filter(k => !new RegExp(`^===\\s*${k}\\s*===`, 'm').test(v));
  if (s.length === 4) { toast('Il preset deve avere almeno una sezione, es. "=== EMAIL EN ==="'); return; }
  store.set('preset', v); for (const k in prepCache) delete prepCache[k];
  toast(s.length ? `Preset salvato (mancano: ${s.join(', ')})` : 'Preset salvato'); renderCarta();
});
$('#swPresetStd').onclick = () => { if (confirm('Rimettere il preset predefinito? Perdi le modifiche.')) { store.set('preset', PRESET_STD); $('#swPreset').value = PRESET_STD; renderCarta(); } };

$('#swNo').onclick = () => { const a = mazzo()[0]; if (a) decidi(a, false); };
$('#swSi').onclick = () => { const a = mazzo()[0]; if (a) decidi(a, true); };
$('#swIndietro').onclick = () => {
  if (!ultimoScarto) return;
  delete opp.visti[ultimoScarto]; ultimoScarto = null; salvaOpp(); aggiornaBadge();
  $('#swIndietro').disabled = true; renderCarta();
};
document.addEventListener('keydown', e => {
  if (!$('#t-swipe').classList.contains('on') || e.target.closest('input,textarea,select')) return;
  if (e.key === 'ArrowLeft') $('#swNo').click();
  if (e.key === 'ArrowRight') $('#swSi').click();
});

// all'avvio: gli invii rimasti a metà (app chiusa durante l'attesa) non partono da soli, vanno tra quelli a mano
for (const u of sw.uscite) if (['attesa', 'invio'].includes(u.stato)) { u.stato = 'manuale'; u.perche = "l'app è stata chiusa prima dell'invio"; }
salvaSw();
onTab.swipe = () => { caricaAccount().then(renderCarta); renderUscite(); };
caricaAccount(); renderUscite();
