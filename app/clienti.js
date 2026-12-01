/* Clienti: contatti, promemoria, preventivi collegati alle tasse, messaggi pronti, piano */
let clienti = store.get('clienti', []);
let cliAperto = null; // id del contatto nell'editor ('' = nuovo)
const salvaClienti = () => { store.set('clienti', clienti); aggiornaBadge(); };

const STATI = {
  nuovo: 'Da contattare', contattato: 'Contattato', trattativa: 'In trattativa',
  preventivo: 'Preventivo inviato', vinto: 'Lavoro confermato', perso: 'Perso / non ora',
};
const CANALI = ['LinkedIn', 'Upwork', 'Fiverr', 'Malt', 'itch.io', 'Discord', 'Game jam', 'Passaparola', 'Email diretta', 'Il mio sito', 'Evento / fiera', 'Mastodon', 'Hacker News', 'Remotive', 'Remote OK', 'We Work Remotely', 'Himalayas', 'Altro'];
const CANALI_EN = ['Upwork', 'Fiverr', 'Mastodon', 'Hacker News', 'Remotive', 'Remote OK', 'We Work Remotely', 'Himalayas'];
const attivo = c => c.stato !== 'vinto' && c.stato !== 'perso';
const oggiIso = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const traGiorni = n => { const d = new Date(); d.setDate(d.getDate() + n); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const quando = g => g < 0 ? `in ritardo di ${-g} ${g === -1 ? 'giorno' : 'giorni'}` : g === 0 ? 'oggi' : g === 1 ? 'domani' : `fra ${g} giorni`;
const nomeCli = c => c.nome + (c.azienda && c.azienda !== c.nome ? ` (${c.azienda})` : '');

function aggiornaBadge() {
  const n = clienti.filter(c => attivo(c) && c.prossima && giorni(c.prossima) <= 0).length + (typeof oppNuovi === 'function' ? oppNuovi() : 0);
  $('#cliBadge').textContent = n || '';
}

/* ---------- regime e tasse (dalla scheda Calcolo tasse) ---------- */
function regimeAttuale() {
  const ricavi = num('#ricavi'), costi = num('#costi'), cassa = $('#cassa').value;
  const F = calcForf(ricavi, costi, cassa), O = calcOrd(ricavi, costi, cassa);
  return ricavi <= P.limiteForf && F.netto >= O.netto ? 'F' : 'O';
}
function carico(reg, ricavi, costi) {
  const R = reg === 'F' ? calcForf(ricavi, costi, $('#cassa').value) : calcOrd(ricavi, costi, $('#cassa').value);
  return R.contr + R.tasse;
}

/* ---------- riepilogo in alto ---------- */
function renderStats() {
  const anno = String(new Date().getFullYear());
  const att = clienti.filter(attivo);
  const daFare = att.filter(c => c.prossima && giorni(c.prossima) <= 0).length;
  const prev = clienti.filter(c => c.stato === 'preventivo');
  const vinti = clienti.filter(c => c.stato === 'vinto' && (c.chiuso || '').startsWith(anno));
  const conf = vinti.reduce((s, c) => s + (+c.valore || 0), 0);
  const chiusi = clienti.filter(c => c.stato === 'vinto' || c.stato === 'perso').length;
  const conv = chiusi ? clienti.filter(c => c.stato === 'vinto').length / chiusi : null;
  const st = (l, v, s = '') => `<div class="stat"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
  $('#cliStats').innerHTML =
    st('Contatti aperti', att.length, `${daFare ? `<b style="color:var(--bad)">${daFare} da richiamare oggi</b>` : 'nessuno in ritardo'}`) +
    st('Preventivi in attesa', eur(prev.reduce((s, c) => s + (+c.valore || 0), 0)), `${prev.length} ${prev.length === 1 ? 'preventivo' : 'preventivi'}`) +
    st(`Lavori confermati ${anno}`, eur(conf), `${pct(conf / P.limiteForf)} del limite forfettario · <a href="#" id="cliPorta">usa nel Calcolo tasse</a>`) +
    st('Preventivi accettati', conv === null ? '—' : pct(conv), conv === null ? 'si calcola quando chiudi i primi' : `su ${chiusi} chiusi`);
  $('#cliPorta').onclick = e => {
    e.preventDefault();
    $('#ricavi').value = Math.round(conf); renderCalc(); vaiTab('calc');
    toast('Incassi del Calcolo tasse = lavori confermati quest\'anno');
  };
}

/* ---------- da fare ---------- */
function renderOggi() {
  const lun = new Date(); lun.setDate(lun.getDate() - ((lun.getDay() + 6) % 7)); lun.setHours(0, 0, 0, 0);
  const nuoviSett = clienti.filter(c => c.creato && new Date(c.creato) >= lun).length;
  const obiettivo = 5;
  const lista = clienti.filter(c => attivo(c) && c.prossima && giorni(c.prossima) <= 7)
    .sort((a, b) => a.prossima.localeCompare(b.prossima));
  const senzaData = clienti.filter(c => attivo(c) && !c.prossima);
  let h = `<div class="muted" style="font-size:13px">Nuovi contatti questa settimana: <b style="color:var(--ink)">${nuoviSett} di ${obiettivo}</b></div>
    <div class="prog"><span style="width:${Math.min(100, nuoviSett / obiettivo * 100)}%"></span></div>`;
  h += lista.map(c => {
    const g = giorni(c.prossima);
    return `<div class="todo"><div class="t"><b>${esc(c.azione || 'Ricontattare')} — ${esc(nomeCli(c))}</b>
      <span class="${g < 0 ? 'pill late' : g === 0 ? 'pill soon' : 'pill ok'}">${quando(g)}</span>
      <span class="muted" style="font-size:13px"> · ${STATI[c.stato]}${c.canale ? ' · ' + esc(c.canale) : ''}</span></div>
      <button class="btn ghost small" data-msg="${c.id}">Messaggio</button>
      <button class="btn small" data-fatto="${c.id}">Fatto</button></div>`;
  }).join('');
  if (senzaData.length) h += `<p class="hint">${senzaData.length} contatti aperti senza una prossima data: aprili e decidi quando risentirli, altrimenti si perdono.</p>`;
  if (!clienti.length) h += `<div class="note info">Inizia aggiungendo 5 contatti: studi o agenzie a cui scrivere, persone conosciute alle jam, annunci su Upwork o Malt. Per ognuno decidi <b>cosa fare</b> e <b>quando</b>: qui ti ricordo chi richiamare.</div>`;
  else if (!lista.length) h += `<p class="muted">Niente in scadenza nei prossimi 7 giorni.</p>`;
  $('#cliOggi').innerHTML = h;
  $('#cliOggi').querySelectorAll('[data-fatto]').forEach(b => b.onclick = () => apriCli(b.dataset.fatto, true));
  $('#cliOggi').querySelectorAll('[data-msg]').forEach(b => b.onclick = () => preparaMsg(b.dataset.msg));
}

/* ---------- elenco ed editor ---------- */
$('#cliFiltro').innerHTML = `<option value="aperti">Aperti</option><option value="">Tutti</option>` +
  Object.entries(STATI).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('#cliFiltro').onchange = renderCliLista;

function renderCliLista() {
  const f = $('#cliFiltro').value;
  const ordine = Object.keys(STATI);
  const l = clienti.filter(c => f === 'aperti' ? attivo(c) : !f || c.stato === f)
    .sort((a, b) => ordine.indexOf(b.stato) - ordine.indexOf(a.stato) || (a.prossima || '9').localeCompare(b.prossima || '9'));
  $('#cliLista').innerHTML = l.map(c => `<div class="cli ${attivo(c) ? '' : 'chiuso'}">
    <div class="top"><span class="nm">${esc(nomeCli(c))}</span>
      <span class="st ${c.stato === 'vinto' ? 'vinto' : c.stato === 'perso' ? 'perso' : c.stato === 'preventivo' ? 'prev' : ''}">${STATI[c.stato]}</span></div>
    <div class="meta">${[c.canale, c.valore ? eur(+c.valore) : '', attivo(c) && c.prossima ? `${esc(c.azione || 'ricontattare')} ${quando(giorni(c.prossima))}` : ''].filter(Boolean).join(' · ')}</div>
    ${c.note ? `<div class="meta">${esc(c.note).slice(0, 160)}</div>` : ''}
    <div class="flex" style="margin-top:6px"><button class="btn ghost small" data-apri="${c.id}">Apri</button>
      <button class="btn ghost small" data-msg="${c.id}">Messaggio</button>
      ${/^https:\/\//.test(c.link || '') ? `<a class="btn ghost small" href="${esc(c.link)}" target="_blank" rel="noopener">Profilo</a>` : ''}</div>
  </div>`).join('') || `<p class="muted">Nessun contatto ${f === 'aperti' ? 'aperto' : 'qui'}.</p>`;
  $('#cliLista').querySelectorAll('[data-apri]').forEach(b => b.onclick = () => apriCli(b.dataset.apri));
  $('#cliLista').querySelectorAll('[data-msg]').forEach(b => b.onclick = () => preparaMsg(b.dataset.msg));
}

function apriCli(id, fatto = false) {
  cliAperto = id;
  const c = clienti.find(x => x.id === id) || { stato: 'nuovo', canale: 'LinkedIn', prossima: oggiIso(), azione: 'Primo messaggio' };
  const v = k => esc(c[k] ?? '');
  const opt = (arr, sel) => arr.map(([k, t]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const ed = $('#cliEditor');
  ed.style.display = 'block';
  ed.innerHTML = `<div class="cli" style="border-color:var(--accent)">
    ${fatto ? `<div class="note info" style="margin-top:0">Fatto! Scrivi com'è andata nelle note e scegli il prossimo passo, oppure segna il contatto come chiuso.</div>` : ''}
    <div class="row2">
      <div><label for="ceNome">Nome</label><input id="ceNome" value="${v('nome')}" placeholder="es. Marco"></div>
      <div><label for="ceAz">Studio / azienda</label><input id="ceAz" value="${v('azienda')}" placeholder="facoltativo"></div>
    </div>
    <div class="row2">
      <div><label for="ceCanale">Dove l'hai trovato</label><select id="ceCanale">${opt(CANALI.map(x => [x, x]), c.canale)}</select></div>
      <div><label for="ceStato">A che punto sei</label><select id="ceStato">${opt(Object.entries(STATI), c.stato)}</select></div>
    </div>
    <div class="row2">
      <div><label for="ceLink">Profilo, email o link</label><input id="ceLink" value="${v('link')}" placeholder="https://… o email"></div>
      <div><label for="ceVal">Valore del lavoro, €</label><input id="ceVal" type="number" min="0" step="50" value="${v('valore')}"></div>
    </div>
    <div class="row2">
      <div><label for="ceAz2">Prossima azione</label><input id="ceAz2" value="${fatto ? '' : v('azione')}" placeholder="es. Mandare follow-up" list="azioni"></div>
      <div><label for="ceData">Quando</label><input id="ceData" type="date" value="${fatto ? traGiorni(5) : v('prossima')}"></div>
    </div>
    <datalist id="azioni"><option>Primo messaggio</option><option>Mandare follow-up</option><option>Chiamata conoscitiva</option><option>Mandare preventivo</option><option>Chiedere risposta al preventivo</option><option>Consegnare milestone</option><option>Chiedere referenza</option></datalist>
    <div class="flex" style="margin-top:6px">${[[2, 'fra 2 giorni'], [5, 'fra 5 giorni'], [14, 'fra 2 settimane'], [60, 'fra 2 mesi']].map(([n, t]) => `<button class="btn ghost small" data-tra="${n}">${t}</button>`).join('')}</div>
    <label for="ceNote">Note (cosa cerca, budget, tempi, com'è andata)</label>
    <textarea id="ceNote" rows="3">${v('note')}</textarea>
    <div class="flex" style="margin-top:10px">
      <button class="btn" id="ceSalva">Salva</button>
      <button class="btn ghost" id="ceAnnulla">Annulla</button>
      ${c.id ? `<button class="btn danger small" id="ceElimina" style="margin-left:auto">Elimina</button>` : ''}
    </div></div>`;
  ed.querySelectorAll('[data-tra]').forEach(b => b.onclick = () => { $('#ceData').value = traGiorni(+b.dataset.tra); });
  $('#ceAnnulla').onclick = chiudiCliEditor;
  $('#ceSalva').onclick = () => {
    const nome = $('#ceNome').value.trim() || $('#ceAz').value.trim();
    if (!nome) { alert('Scrivi almeno il nome o lo studio.'); return; }
    const stato = $('#ceStato').value;
    const nuovo = {
      ...c, id: c.id || nuovoId(), creato: c.creato || new Date().toISOString(),
      nome, azienda: $('#ceAz').value.trim(), canale: $('#ceCanale').value, stato,
      link: $('#ceLink').value.trim(), valore: $('#ceVal').value, azione: $('#ceAz2').value.trim(),
      prossima: $('#ceData').value, note: $('#ceNote').value,
    };
    if (attivo(nuovo)) delete nuovo.chiuso;
    else if (attivo(c) || !c.chiuso) nuovo.chiuso = oggiIso(); // appena chiuso: conta per l'anno di oggi
    const i = clienti.findIndex(x => x.id === nuovo.id);
    i >= 0 ? clienti[i] = nuovo : clienti.push(nuovo);
    salvaClienti(); chiudiCliEditor();
    toast(stato === 'vinto' ? 'Lavoro confermato: ricordati di mettere da parte le tasse!' : 'Contatto salvato');
  };
  if (c.id) $('#ceElimina').onclick = () => {
    if (!confirm(`Eliminare ${nomeCli(c)}?`)) return;
    clienti = clienti.filter(x => x.id !== c.id); salvaClienti(); chiudiCliEditor();
  };
  ed.scrollIntoView({ behavior: 'smooth', block: 'center' });
  $('#ceNome').focus();
}
function chiudiCliEditor() { cliAperto = null; $('#cliEditor').style.display = 'none'; renderClienti(); }
$('#cliNuovo').onclick = () => apriCli('');

/* ---------- quanto chiedere ---------- */
function preventivo() {
  const giorniLav = num('#pvGiorni'), tariffa = num('#pvTariffa'), spese = num('#pvSpese');
  const imp = Math.round(giorniLav * tariffa);
  const reg = regimeAttuale(), base = num('#ricavi'), costi = num('#costi');
  const tasse = carico(reg, base + imp, costi + (reg === 'O' ? spese : 0)) - carico(reg, base, costi);
  const netto = imp - spese - tasse;
  return { giorniLav, tariffa, spese, imp, reg, base, tasse, netto };
}
function renderPreventivo() {
  const p = preventivo();
  const r = (l, v, cls = '') => `<tr class="${cls}"><td>${l}</td><td class="n">${v}</td></tr>`;
  let h = `<table style="margin-top:12px">` +
    r('Prezzo al cliente', eur(p.imp) + (p.reg === 'O' ? ` <span class="muted">+ IVA 22% = ${eur(p.imp * 1.22)}</span>` : ' <span class="muted">(senza IVA)</span>')) +
    r('Tasse e contributi in più', '−' + eur(p.tasse)) +
    (p.spese ? r('Spese', '−' + eur(p.spese)) : '') +
    r('Ti resta in tasca', eur(p.netto), 'tot') +
    r('Al giorno, pulito', p.giorniLav ? eur(p.netto / p.giorniLav) : '—') + `</table>
    <p class="hint">Regime ${p.reg === 'F' ? 'forfettario' : 'ordinario'} e altri incassi dell'anno (${eur(p.base)}) presi dalla scheda Calcolo tasse.</p>`;
  if (p.reg === 'F' && p.base + p.imp > P.limiteForf) h += `<div class="note warn">Con questo lavoro superi ${eur(P.limiteForf)} di incassi: dall'anno prossimo esci dal forfettario${p.base + p.imp > P.uscitaImmediata ? ', e sopra ' + eur(P.uscitaImmediata) + ' subito' : ''}. Valuta con il commercialista se incassarne una parte l'anno dopo.</div>`;
  if (p.giorniLav && p.netto / p.giorniLav < 100) h += `<div class="note warn">Meno di 100 € netti al giorno: considera che non tutti i giorni dell'anno saranno pagati. Guarda "Che tariffa mi serve?" qui sotto.</div>`;
  $('#pvRis').innerHTML = h;

  // tariffa necessaria per l'obiettivo
  const ob = num('#obNetto'), gg = Math.max(1, num('#obGiorni')), costi = num('#costi'), cassa = $('#cassa').value;
  const nettoA = ric => { const F = calcForf(ric, costi, cassa), O = calcOrd(ric, costi, cassa); return ric <= P.limiteForf ? Math.max(F.netto, O.netto) : O.netto; };
  let lo = 0, hi = 400000;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; nettoA(m) < ob ? lo = m : hi = m; }
  const lordo = hi;
  $('#obRis').innerHTML = `<div class="note good">Ti servono circa <b>${eur(lordo)}</b> di incassi all'anno: una tariffa di <b>${eur(lordo / gg)} al giorno</b> (${eur(lordo / gg / 8)} all'ora su 8 ore).</div>
    <div class="flex"><button class="btn ghost small" id="obUsa">Usa questa tariffa nel preventivo</button></div>
    ${lordo > P.limiteForf ? `<p class="hint">Sopra ${eur(P.limiteForf)} sei in ordinario: il calcolo ne tiene già conto.</p>` : ''}`;
  $('#obUsa').onclick = () => { $('#pvTariffa').value = Math.ceil(lordo / gg / 10) * 10; renderPreventivo(); };
  store.set('pv', Object.fromEntries(PV_IDS.map(id => [id, $('#' + id).value])));
}
const PV_IDS = ['pvGiorni', 'pvTariffa', 'pvSpese', 'obNetto', 'obGiorni'];
{ const s = store.get('pv', null); if (s) PV_IDS.forEach(id => { if (s[id] !== undefined) $('#' + id).value = s[id]; }); }
PV_IDS.forEach(id => $('#' + id).addEventListener('input', renderPreventivo));
CALC_IDS.forEach(id => $('#' + id).addEventListener('input', () => { renderPreventivo(); renderStats(); }));

$('#pvCopia').onclick = () => {
  const p = preventivo(), io = profilo();
  const c = clienti.find(x => x.id === $('#pvCliente').value);
  const t = [
    `PREVENTIVO${c ? ' per ' + nomeCli(c) : ''}`,
    `Data: ${new Date().toLocaleDateString('it-IT')} — valido 30 giorni`, '',
    `Attività: ${io.cosa}.`,
    `Impegno stimato: ${p.giorniLav.toLocaleString('it-IT')} giornate di lavoro.`, '',
    `Compenso: ${eur2(p.imp)} €` + (p.reg === 'O' ? ` + IVA 22% (${eur2(p.imp * .22)} €) = ${eur2(p.imp * 1.22)} €` : ''),
    p.reg === 'F'
      ? 'Operazione effettuata ai sensi dell\'art. 1, commi da 54 a 89, della Legge n. 190/2014 (regime forfettario): non soggetta a IVA e a ritenuta d\'acconto. Marca da bollo di 2 € sulla fattura a carico del cliente.'
      : 'Se il cliente è un sostituto d\'imposta, sul compenso si applica la ritenuta d\'acconto del 20%.',
    '',
    'Pagamento: 30% all\'accettazione, 40% alla consegna della prima versione giocabile, 30% alla consegna finale.',
    'Comprese 2 tornate di modifiche; le richieste oltre il perimetro concordato vengono preventivate a parte.',
    'Il codice e gli asset realizzati passano al cliente al saldo dell\'ultima fattura.', '',
    [io.nome, io.sito].filter(Boolean).join(' — '),
  ].join('\n');
  copia(t);
};
$('#pvAssegna').onclick = () => {
  const c = clienti.find(x => x.id === $('#pvCliente').value);
  if (!c) { toast('Scegli prima un contatto'); return; }
  c.valore = preventivo().imp;
  if (['nuovo', 'contattato', 'trattativa'].includes(c.stato)) { c.stato = 'preventivo'; c.azione = 'Chiedere risposta al preventivo'; c.prossima = traGiorni(5); }
  salvaClienti(); renderClienti(); toast(`Preventivo di ${eur(c.valore)} assegnato a ${c.nome}`);
};

/* ---------- messaggi pronti ---------- */
// Ogni messaggio esce completo in italiano e in inglese. Le frasi hanno più varianti: quando copi un
// messaggio, quella combinazione viene segnata come inviata e non ti viene più proposta.
const PROFILO_IDS = ['ioNome', 'ioSito', 'ioEmail', 'ioCosa', 'ioCosaEn'];
{ const s = store.get('profilo', null); if (s) PROFILO_IDS.forEach(id => { if (s[id]) $('#' + id).value = s[id]; }); }
const profilo = () => ({
  nome: $('#ioNome').value.trim(), sito: $('#ioSito').value.trim(), email: $('#ioEmail').value.trim(),
  cosa: $('#ioCosa').value.trim() || 'sviluppo di videogiochi', cosaEn: $('#ioCosaEn').value.trim() || 'game development',
});
PROFILO_IDS.forEach(id => $('#' + id).addEventListener('input', () => { store.set('profilo', Object.fromEntries(PROFILO_IDS.map(k => [k, $('#' + k).value]))); scriviMsg(); }));

const inglese = c => CANALI_EN.includes(c.canale);
// "Ciao Marco," ma non con un nome utente tipo mario@mastodon.social o con il nome della bacheca
// ...e nemmeno con il nome dello studio o l'utente che ha pubblicato l'annuncio (finché non scrivi il nome di una persona)
const nomeVero = c => c.nome && !/[@/]/.test(c.nome) && !CANALI.includes(c.nome) && c.nome !== c.azienda && c.nome !== c.autoreAnnuncio ? c.nome.split(' ')[0] : '';
const firma = io => [io.nome, io.sito, io.email].filter(Boolean).join('\n');
// titolo dell'annuncio, solo per i contatti presi da una bacheca (le note degli altri sono appunti tuoi)
const annuncio = c => inglese(c) ? (c.note || '').split('\n')[0].trim().replace(/[.!:]+$/, '').slice(0, 90) : '';
const entro = (n, L) => new Date(traGiorni(n) + 'T00:00:00').toLocaleDateString(L ? 'en-GB' : 'it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const soldi = (n, L) => L ? (+n).toLocaleString('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }) : eur(+n);

// pezzi comuni: ogni opzione è [italiano, inglese]
const saluto = c => { const n = nomeVero(c); return n
  ? [[`Ciao ${n},`, `Hi ${n},`], [`Buongiorno ${n},`, `Hello ${n},`], [`Ciao ${n}!`, `Dear ${n},`]]
  : [['Ciao,', 'Hi there,'], ['Buongiorno,', 'Hello,'], ['Salve,', 'Hello there,']]; };
const sito = io => io.sito
  ? [[`Qui trovi i miei progetti e i servizi che offro: ${io.sito}`, `You can find my projects and services here: ${io.sito}`],
     [`Alcuni lavori recenti sono sul mio sito: ${io.sito}`, `Some of my recent work is on my site: ${io.sito}`],
     [`Portfolio e servizi: ${io.sito}`, `Portfolio and services: ${io.sito}`]]
  : [['', '']];
const CHIUSURE = [['Grazie e buon lavoro,', 'Thanks, and have a good day,'], ['A presto,', 'Talk soon,'], ['Un saluto,', 'Best regards,'],
  ['Buona giornata,', 'Have a great day,'], ['Grazie,', 'Thanks,'], ['Cordiali saluti,', 'Kind regards,']];
const chi = (io, L) => L ? (io.nome ? `${io.nome}, a freelance game developer` : 'a freelance game developer')
  : (io.nome ? `${io.nome}, game developer freelance` : 'un game developer freelance');
// "Ciao Marco!" vuole la maiuscola dopo, "Ciao Marco," no
const attacca = (sal, testo) => sal.endsWith('!') || sal.endsWith('.') ? testo[0].toUpperCase() + testo.slice(1) : testo;

// ogni modello riceve s(opzioni) che sceglie una variante e L (0 italiano, 1 inglese); restituisce i paragrafi
const MESSAGGI = {
  primo: ['Primo contatto a uno studio o agenzia', (c, io, s, L) => {
    const sal = s(saluto(c)), az = c.azienda;
    return [sal,
      attacca(sal, s([[`sono ${chi(io, 0)}: mi occupo di ${io.cosa}.`, `I'm ${chi(io, 1)}: I build ${io.cosaEn}.`],
        [`mi presento: sono ${chi(io, 0)} e mi occupo di ${io.cosa}.`, `Let me introduce myself: I'm ${chi(io, 1)} specialising in ${io.cosaEn}.`],
        [`ti scrivo perché sono ${chi(io, 0)}: mi occupo di ${io.cosa}.`, `I'm reaching out because I'm ${chi(io, 1)}, focused on ${io.cosaEn}.`]])),
      s(az ? [[`Seguo i lavori di ${az} e mi piacerebbe collaborare con voi.`, `I've been following ${az}'s work and would love to collaborate.`],
              [`Ho visto i progetti di ${az} e credo di potervi essere utile.`, `I've seen ${az}'s projects and I think I could be useful to your team.`],
              [`Mi piacerebbe molto lavorare con ${az}.`, `I'd really like to work with ${az}.`]]
           : [['Mi piacerebbe collaborare con voi.', "I'd love to collaborate with you."],
              ['Credo di potervi essere utile.', 'I think I could be useful to your team.'],
              ['Mi piacerebbe lavorare con il vostro team.', "I'd like to work with your team."]]) + ' ' +
      s([['Se vi capita di avere picchi di lavoro o progetti da prototipare in fretta, posso darvi una mano come supporto esterno', 'If you ever have workload peaks or projects to prototype quickly, I can help as external support'],
         ["Quando c'è da rinforzare il team per una scadenza o da provare un'idea in poco tempo, posso affiancarvi da esterno", 'When you need extra hands before a deadline or want to test an idea quickly, I can join you as an external developer'],
         ['Posso lavorare con voi a progetto, senza impegni lunghi, quando serve un programmatore in più', 'I can work with you on a per-project basis, with no long commitment, whenever you need an extra programmer']]) + ': ' +
      s([["gameplay, IA dei nemici, generazione procedurale, VR/AR, multiplayer, tool per l'editor e ottimizzazione", 'gameplay, enemy AI, procedural generation, VR/AR, multiplayer, editor tools and optimisation'],
         ["prototipi giocabili, sistemi di gameplay, VR/AR, tool per l'editor e ottimizzazione delle prestazioni", 'playable prototypes, gameplay systems, VR/AR, editor tools and performance optimisation'],
         ['meccaniche di gioco, IA, multiplayer, VR/AR e strumenti per il team', 'game mechanics, AI, multiplayer, VR/AR and tools for the team']]) + '.',
      s(sito(io)),
      s([['Ti va una chiamata di 15 minuti nelle prossime settimane per capire se posso esservi utile?', 'Would you be open to a 15-minute call in the next few weeks to see if I could help?'],
         ['Se vi può interessare, ti mando volentieri qualche esempio più vicino ai vostri progetti, oppure ci sentiamo 15 minuti quando ti è comodo.', "If it sounds interesting, I'm happy to send examples closer to your projects, or we could have a quick 15-minute call whenever suits you."],
         ['Hai 15 minuti questa settimana o la prossima per una chiamata veloce?', 'Do you have 15 minutes this week or next for a quick call?']]),
      s(CHIUSURE) + '\n' + firma(io)];
  }],
  annuncio: ['Risposta a un annuncio di lavoro', (c, io, s, L) => {
    const sal = s(saluto(c)), a = annuncio(c);
    return [sal,
      attacca(sal, s(a ? [[`ho letto il tuo annuncio "${a}" e mi farebbe piacere darti una mano.`, `I read your post "${a}" and I'd be glad to help.`],
                          [`ti scrivo per il tuo annuncio "${a}": credo di essere la persona giusta.`, `I'm writing about your post "${a}": I think I'm a good fit.`],
                          [`ho visto "${a}" e mi interessa molto.`, `I saw "${a}" and I'm very interested.`]]
                       : [['ho letto il tuo annuncio e mi farebbe piacere darti una mano.', "I read your post and I'd be glad to help."],
                          ['ti scrivo per il tuo annuncio: credo di essere la persona giusta.', "I'm writing about your job post: I think I'm a good fit."],
                          ['ho visto la tua ricerca e mi interessa molto.', "I saw you're looking for a developer and I'm very interested."]])) + ' ' +
      s([[`Sono ${chi(io, 0)}: mi occupo di ${io.cosa}.`, `I'm ${chi(io, 1)} working on ${io.cosaEn}.`],
         [`Lavoro come game developer freelance: ${io.cosa}.`, `I work as a freelance game developer: ${io.cosaEn}.`]]),
      s([["Ho lavorato su progetti per PC, console, mobile e VR/AR, occupandomi di gameplay, IA dei nemici, generazione procedurale, multiplayer e tool per l'editor.", "I've worked on PC, console, mobile and VR/AR projects, covering gameplay, enemy AI, procedural generation, multiplayer and editor tools."],
         ["Ho seguito progetti su PC, console, mobile e VR/AR: gameplay, IA, generazione procedurale, multiplayer e tool per l'editor.", "I've delivered projects on PC, console, mobile and VR/AR: gameplay, AI, procedural generation, multiplayer and editor tools."]]),
      s([['Come lavorerei:', 'How I would approach it:'], ['La mia proposta:', 'My plan:']]) + '\n' +
      '1. ' + s([['Una breve chiamata o chat per definire obiettivi, priorità e scadenza.', 'A short call or chat to agree on scope, priorities and deadline.'],
                 ['Prima di tutto chiariamo insieme cosa serve e per quando.', 'First, we agree together on what you need and by when.']]) + '\n' +
      '2. ' + s([['Una prima versione giocabile entro 1-2 settimane, così vedi subito i progressi.', 'A first playable build within 1–2 weeks, so you can see progress early.'],
                 ['Ti mando presto una build giocabile da provare, poi aggiornamenti regolari.', 'You get an early playable build to try, then regular updates.']]) + '\n' +
      '3. ' + s([['Alla consegna ricevi il progetto completo con i sorgenti e la documentazione.', 'On delivery you receive the full source project and documentation.'],
                 ['Alla fine ti consegno sorgenti, build e una breve documentazione.', 'At the end I hand over the source, the builds and short documentation.']]),
      s(sito(io)),
      s([['Mi diresti i tempi e se hai già grafica o un documento di design? Così ti mando un preventivo preciso.', "Could you tell me your timeline and whether you already have art assets or a design document? Then I'll send you a precise estimate."],
         ['Se mi dici scadenza e budget indicativo, ti preparo una stima precisa.', "If you share your deadline and a rough budget, I'll prepare a precise estimate."],
         ['Possiamo sentirci quando vuoi: intanto mi basta sapere scadenza e materiale già pronto per darti una stima.', 'Happy to chat whenever suits you; meanwhile, knowing your deadline and any existing assets is enough for me to give you an estimate.']]),
      s(CHIUSURE) + '\n' + firma(io)];
  }],
  risposta: ['Risposta a chi ti ha chiesto un lavoro', (c, io, s, L) => {
    const sal = s(saluto(c));
    return [sal,
      attacca(sal, s([['grazie per avermi scritto! Il progetto mi interessa.', "Thanks for reaching out! I'm interested in the project."],
                      ['grazie del messaggio, il progetto mi piace molto.', 'Thanks for your message, I really like the project.'],
                      ['grazie per la richiesta: il progetto mi incuriosisce.', 'Thanks for getting in touch, the project sounds great.']])) + ' ' +
      s([['Per prepararti un preventivo preciso mi servono alcune informazioni:', 'To prepare an accurate quote I need a few details:'],
         ['Per darti tempi e costi precisi ti chiedo qualche dettaglio:', 'To give you accurate timing and costs, could you tell me:']]) + '\n\n' +
      (L ? ['1. Which platforms should it run on (PC, console, mobile, VR)?', '2. Do you already have a design document, references or art assets?',
            '3. When do you need a first playable version, and the final delivery?', '4. Do you have a rough budget in mind?']
         : ['1. Su quali piattaforme deve girare (PC, console, mobile, VR)?', '2. Hai già un documento di design, delle reference o degli asset grafici?',
            '3. Entro quando ti serve una prima versione giocabile, e la consegna finale?', '4. Hai un budget indicativo in mente?']).join('\n'),
      s([['Se preferisci ne parliamo in una breve chiamata: dimmi tu quando ti è comodo.', 'If you prefer, we can discuss it on a short call: just let me know when suits you.'],
         ['Se ti è più comodo, possiamo anche sentirci al telefono o in videochiamata.', "If it's easier, we can also talk it through on a call."]]),
      s(CHIUSURE) + '\n' + firma(io)];
  }],
  followup: ['Follow-up dopo qualche giorno di silenzio', (c, io, s, L) => {
    const sal = s(saluto(c)), a = annuncio(c), rIt = a ? ` sul tuo annuncio "${a}"` : '', rEn = a ? ` about "${a}"` : '';
    return [sal,
      attacca(sal, s([[`ti riscrivo per sapere se hai avuto modo di leggere il mio messaggio${rIt}.`, `I'm following up on my message${rEn}.`],
                      [`torno a scriverti dopo il mio ultimo messaggio${rIt}.`, `Just checking in after my last message${rEn}.`],
                      [`volevo sapere se hai visto il mio messaggio${rIt}.`, `I wanted to check whether you saw my message${rEn}.`]])) + ' ' +
      s([['So che i periodi sono pieni, quindi nessuna fretta: se ora non è il momento, dimmelo pure e ti ricontatto più avanti.', "I know things get busy, so no rush: if now isn't the right time, just let me know and I'll get back to you later."],
         ['Se cercate ancora qualcuno mi farebbe piacere fare due chiacchiere; se avete già trovato, nessun problema e in bocca al lupo per il progetto!', "If you're still looking I'd be happy to have a quick chat; if you've already found someone, no worries, and good luck with the project!"],
         ['Resto a disposizione se vuoi approfondire; se invece non fa per voi, basta una riga e non ti disturbo più.', "I'm available if you'd like to discuss further; if it's not a fit, a quick line is enough and I won't bother you again."]]),
      s(sito(io)),
      s(CHIUSURE) + '\n' + firma(io)];
  }],
  preventivo: ['Invio del preventivo', (c, io, s, L) => {
    const sal = s(saluto(c)), v = c.valore ? ` (${soldi(c.valore, L)})` : '';
    return [sal,
      attacca(sal, s([[`come d'accordo ti mando il preventivo per il progetto${v}.`, `As agreed, here is the quote for the project${v}.`],
                      [`ecco il preventivo di cui abbiamo parlato${v}.`, `Here is the quote we discussed${v}.`],
                      [`ti allego il preventivo per il progetto${v}.`, `Please find attached the quote for the project${v}.`]])) + ' ' +
      s([['Ho diviso il lavoro in tappe, con una prima versione giocabile da provare presto, così puoi vedere i progressi e correggere la rotta prima che costi caro.', "I've split the work into milestones, with an early playable build, so you can see progress and change direction before it gets expensive."],
         ['Il lavoro è diviso in tappe: dopo ognuna ricevi una versione da provare, così decidi tu se proseguire o cambiare qualcosa.', 'The work is split into milestones: after each one you get a build to try, so you decide whether to continue or change something.']]),
      s([['Il preventivo è valido 30 giorni. Se qualcosa non torna o vuoi ridurre il perimetro per stare in un budget diverso, ne parliamo volentieri.', "The quote is valid for 30 days. If anything is unclear, or you'd like to reduce the scope to fit a different budget, I'm happy to discuss it."],
         ['Resta valido 30 giorni. Se vuoi togliere o aggiungere qualcosa per adattarlo al budget, dimmelo e lo rivediamo insieme.', "It's valid for 30 days. If you'd like to remove or add something to fit your budget, let me know and we'll review it together."]]),
      s(CHIUSURE) + '\n' + firma(io)];
  }],
  sollecito: ['Chiedere risposta a un preventivo', (c, io, s, L) => {
    const sal = s(saluto(c)), d = entro(7, L);
    return [sal,
      attacca(sal, s([['ti scrivo per sapere se hai avuto modo di valutare il preventivo.', "I'm writing to ask whether you've had a chance to review the quote."],
                      ["volevo sapere se hai potuto dare un'occhiata al preventivo.", "I wanted to check whether you've had a chance to look at the quote."]])) + ' ' +
      s([['Se ci sono dubbi su tempi, costi o su cosa è incluso, posso adattarlo o spiegarti meglio le singole voci.', "If you have any questions about timing, costs or what's included, I can adjust it or explain each item."],
         ['Se qualcosa non ti convince, posso rivederlo o spiegarti voce per voce cosa comprende.', "If something doesn't convince you, I can revise it or walk you through each item."]]),
      s([[`Per organizzare il calendario dei prossimi mesi mi servirebbe una risposta entro ${d}: dopo quella data non posso garantire gli stessi tempi di consegna.`, `To plan my schedule for the coming months I'd need an answer by ${d}: after that date I can't guarantee the same delivery times.`],
         [`Ti chiederei una risposta entro ${d}, così posso tenerti libero il posto in calendario.`, `Could you let me know by ${d}? That way I can keep the slot in my schedule free for you.`]]),
      s(CHIUSURE) + '\n' + firma(io)];
  }],
  referenza: ['Chiedere una referenza a un cliente soddisfatto', (c, io, s, L) => {
    const sal = s(saluto(c));
    return [sal,
      attacca(sal, s([[`è stato un piacere lavorare con ${c.azienda || 'te'}! Avrei due piccole richieste:`, `It was a pleasure working with ${c.azienda || 'you'}! I have two small requests:`],
                      ['grazie ancora per il lavoro fatto insieme! Posso chiederti due piccoli favori?', 'Thanks again for the work we did together! Could I ask you two small favours?']])) + '\n\n' +
      s([["1. Mi scriveresti due righe su com'è andata, da mettere nel mio portfolio e su LinkedIn?\n2. Se conosci qualcuno che potrebbe aver bisogno di uno sviluppatore di videogiochi, mi faresti il suo nome?",
          '1. Would you write a couple of lines about how it went, for my portfolio and LinkedIn?\n2. If you know anyone who might need a game developer, could you introduce us?'],
         ['1. Due righe di commento sul lavoro, da pubblicare sul mio sito e su LinkedIn.\n2. Il nome di qualcuno a cui potrebbe servire uno sviluppatore Unity o Unreal.',
          '1. A short comment about the work, to publish on my site and LinkedIn.\n2. The name of someone who might need a Unity or Unreal developer.'],
         ["1. Un breve commento sul progetto, che pubblicherei sul sito e su LinkedIn.\n2. Se ti viene in mente uno studio o un'azienda a cui potrei essere utile, mi basta un nome.",
          "1. A brief comment on the project, which I'd publish on my site and LinkedIn.\n2. If a studio or company comes to mind that I could help, a name is all I need."]]),
      s([['In ogni caso resto disponibile per le prossime versioni del progetto.', "Either way, I'm available for the next versions of the project."],
         ['E naturalmente ci sono per aggiornamenti e nuove versioni.', "And of course I'm here for updates and new versions."],
         ['Se servirà mettere mano di nuovo al gioco, sai dove trovarmi.', 'If the game ever needs more work, you know where to find me.']]),
      s([['Grazie ancora,', 'Thanks again,'], ['Un caro saluto,', 'Warm regards,'], ['A presto,', 'Talk soon,']]) + '\n' + firma(io)];
  }],
};
$('#msgTipo').innerHTML = Object.entries(MESSAGGI).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('');
const suggerito = c => c.stato === 'nuovo' ? (inglese(c) ? 'annuncio' : 'primo')
  : c.stato === 'preventivo' ? 'sollecito' : c.stato === 'vinto' ? 'referenza' : c.stato === 'trattativa' ? 'preventivo' : 'followup';

// generatore pseudo-casuale con seme: stesso seme, stesso testo (così il testo non cambia mentre scrivi i tuoi dati)
const casuale = seme => () => { seme = seme + 0x6D2B79F5 | 0; let t = Math.imul(seme ^ seme >>> 15, 1 | seme); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function genera(tipo, c, io, seme) {
  const scelte = [], out = [];
  for (const L of [0, 1]) {
    const r = casuale(Math.imul(seme ^ 0x9E3779B9, 0x85EBCA6B));
    const s = opz => { const i = Math.floor(r() * opz.length); if (!L) scelte.push(i); return opz[i][L]; };
    out[L] = MESSAGGI[tipo][1](c, io, s, L).filter(Boolean).join('\n\n');
  }
  return { tipo, it: out[0], en: out[1], firma: scelte.join('.') };
}
let msgOra = null, msgAltra = 0, msgEvita = '';
function scegliVersione(tipo, c, io) {
  const inviati = store.get('msgInviati', {})[tipo] || [], usate = new Set(inviati);
  const ultimi = [...inviati.slice(-6), msgEvita].filter(Boolean).map(f => f.split('.'));
  // quante frasi ha in comune con gli ultimi messaggi inviati: si sceglie la versione più diversa
  const somiglia = m => { const f = m.firma.split('.'); return ultimi.reduce((n, u) => n + f.filter((x, i) => x === u[i]).length, 0); };
  const base = store.get('msgSeme', 1) * 7919 + msgAltra * 104729;
  let meglio = null, ripetuta = null;
  for (let t = 0; t < 120; t++) {
    const m = genera(tipo, c, io, base + t);
    if (usate.has(m.firma) || m.firma === msgEvita) { ripetuta ||= m; continue; }
    m.punti = somiglia(m);
    if (!meglio || m.punti < meglio.punti) meglio = m;
  }
  if (meglio) return { ...meglio, nuova: true, usate: usate.size };
  // varianti esaurite: si dimenticano le più vecchie e si ricomincia, evitando comunque le ultime
  const d = store.get('msgInviati', {});
  if ((d[tipo] || []).length > 6) { d[tipo] = d[tipo].slice(-6); store.set('msgInviati', d); return scegliVersione(tipo, c, io); }
  return { ...ripetuta, nuova: false, usate: usate.size };
}
function scriviMsg() {
  const c = clienti.find(x => x.id === $('#msgCli').value) || { nome: '', azienda: '' };
  const io = profilo();
  // una riscrittura dell'IA resta finché non cambi messaggio, contatto o chiedi un'altra versione
  if (msgOra?.ia && msgOra.cli === $('#msgCli').value && msgOra.tipo === $('#msgTipo').value) return;
  msgOra = { ...scegliVersione($('#msgTipo').value, c, io), cli: $('#msgCli').value };
  $('#msgTesto').value = msgOra.it; $('#msgTestoEn').value = msgOra.en;
  const en = inglese(c);
  $('#msgLabIt').textContent = 'Italiano' + (c.id && !en ? ' · da usare per questo contatto' : '');
  $('#msgLabEn').textContent = 'English' + (c.id && en ? ' · da usare per questo contatto' : '');
  $('#msgInfo').textContent = (msgOra.nuova ? 'Versione mai inviata.' : 'Hai già usato tutte le varianti: questa è ripetuta.') +
    (msgOra.usate ? ` Di questo messaggio ne hai già copiate ${msgOra.usate} diverse.` : ' Ogni volta che copi, il prossimo esce con parole diverse.');
  const manca = !io.nome || !io.sito;
  $('#msgProfilo').style.display = manca ? 'block' : 'none';
  if (manca) $('#msgDati').open = true;
}
function preparaMsg(id) {
  const c = clienti.find(x => x.id === id); if (!c) return;
  $('#msgCli').value = id; $('#msgTipo').value = suggerito(c);
  scriviMsg(); $('#msgTesto').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
// copiare = inviare: la combinazione di frasi viene segnata e non sarà più proposta
function segnaInviato() {
  if (!msgOra) return;
  const d = store.get('msgInviati', {}), l = d[msgOra.tipo] ||= [];
  if (l.includes(msgOra.firma)) return;
  l.push(msgOra.firma); if (l.length > 500) l.shift();
  store.set('msgInviati', d); store.set('msgSeme', store.get('msgSeme', 1) + 1);
}
$('#msgTipo').onchange = () => { msgEvita = ''; scriviMsg(); };
$('#msgCli').onchange = () => { msgEvita = ''; scriviMsg(); };
$('#msgCopia').onclick = () => { copia($('#msgTesto').value); segnaInviato(); };
$('#msgCopiaEn').onclick = () => { copia($('#msgTestoEn').value); segnaInviato(); };
$('#msgAltra').onclick = () => { msgEvita = msgOra?.firma || ''; msgAltra++; if (msgOra) msgOra.ia = false; scriviMsg(); };

/* ---------- copia e apri: il passo più vicino all'invio automatico ---------- */
// LinkedIn, Upwork e le bacheche vietano l'invio automatico (rischi il blocco dell'account), quindi l'app
// prepara tutto e apre la pagina giusta: a te resta incollare e premere Invia.
const emailDi = c => { const m = (c.link || '').trim().replace(/^mailto:/i, ''); return /^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i.test(m) && c.canale !== 'Mastodon' ? m : ''; };
function oggetto(c, L) {
  const a = annuncio(c), t = $('#msgTipo').value;
  if (t === 'annuncio' && a) return (L ? 'Application: ' : 'Candidatura: ') + a;
  if (t === 'preventivo' || t === 'sollecito') return L ? 'Quote for your project' : 'Preventivo per il tuo progetto';
  if (t === 'referenza') return L ? 'A small request' : 'Una piccola richiesta';
  if (t === 'followup') return L ? 'Following up' : 'Ti riscrivo';
  return L ? 'Freelance game developer – Unity & Unreal' : 'Game developer freelance – Unity e Unreal';
}
$('#msgInvia').onclick = async () => {
  const c = clienti.find(x => x.id === $('#msgCli').value);
  const L = c && inglese(c) ? 1 : 0, testo = L ? $('#msgTestoEn').value : $('#msgTesto').value;
  await copia(testo); segnaInviato();
  const email = c && emailDi(c);
  if (email) {
    const base = `mailto:${email}?subject=${encodeURIComponent(oggetto(c, L))}`;
    const conTesto = `${base}&body=${encodeURIComponent(testo)}`;
    await window.api?.apriEmail(conTesto.length < 1900 ? conTesto : base); // i link troppo lunghi vengono tagliati da Windows
    toast(conTesto.length < 1900 ? 'Email pronta: controlla e premi Invia' : "Email aperta: incolla il testo (è già negli appunti)");
  } else if (c?.link && /^https:\/\//.test(c.link)) {
    window.open(c.link, '_blank'); toast('Testo copiato: incollalo nella pagina che si è aperta');
  } else toast('Testo copiato. Il contatto non ha email o link: incollalo dove vuoi inviarlo');
  if (c && c.stato === 'nuovo') {
    Object.assign(c, { stato: 'contattato', azione: 'Follow-up se non risponde', prossima: traGiorni(5) });
    salvaClienti(); renderClienti(); toast('Segnato come contattato: ti ricordo il follow-up tra 5 giorni');
  }
};

/* ---------- riscrittura con la tua IA locale (Ollama) ---------- */
let modelliCaricati = false;
async function caricaModelli() {
  if (modelliCaricati) return true;
  const sel = $('#llmModello'), r = await window.api.modelliIA();
  if (r.errore) { toast(r.errore); return false; }
  if (!r.modelli.length) { toast('In Ollama non c\'è nessun modello: scaricane uno, per esempio gemma3'); return false; }
  const pref = store.get('llm', {}).modello;
  const scelto = r.modelli.includes(pref) ? pref : r.modelli.find(m => /gemma|qwen|llama|mistral/i.test(m)) || r.modelli[0];
  sel.innerHTML = r.modelli.map(m => `<option ${m === scelto ? 'selected' : ''}>${esc(m)}</option>`).join('');
  modelliCaricati = true; return true;
}
if (!window.api?.riscriviIA) { $('#msgIA').hidden = true; $('#llmModello').hidden = true; }
else {
  { const p = store.get('llm', {}).modello; if (p) $('#llmModello').innerHTML = `<option>${esc(p)}</option>`; }
  $('#llmModello').addEventListener('focus', caricaModelli);
  $('#llmModello').onchange = () => store.set('llm', { modello: $('#llmModello').value });
}
$('#msgIA').onclick = async () => {
  const b = $('#msgIA');
  b.disabled = true; b.textContent = 'Avvio Ollama…';
  try {
    if (!(await caricaModelli())) return;
    const modello = $('#llmModello').value; store.set('llm', { modello });
    const c = clienti.find(x => x.id === $('#msgCli').value), io = profilo();
    const contesto = c ? [c.nome && `Contatto: ${c.nome}`, c.azienda && `Studio/azienda: ${c.azienda}`, c.canale && `Trovato su: ${c.canale}`,
      c.note && `Annuncio o note:\n${c.note.slice(0, 2000)}`].filter(Boolean).join('\n') : '';
    b.textContent = `${modello} sta scrivendo…`;
    const r = await window.api.riscriviIA({ modello, it: $('#msgTesto').value, en: $('#msgTestoEn').value, contesto });
    if (r.errore) { toast('IA non riuscita: ' + r.errore); return; }
    // la firma deve restare: se l'IA l'ha persa, la rimetto
    const f = firma(io), fissa = t => (f && !t.includes(io.nome || io.sito) ? `${t}\n${f}` : t);
    msgOra = { ...msgOra, it: fissa(r.it), en: fissa(r.en), ia: true };
    $('#msgTesto').value = msgOra.it; $('#msgTestoEn').value = msgOra.en;
    $('#msgInfo').textContent = `Riscritto da ${modello} sul tuo computer. Rileggilo prima di inviarlo: l'IA può sbagliare un dettaglio.` +
      (/\[|\]|\{|\}/.test(msgOra.it + msgOra.en) ? ' Attenzione: contiene parentesi da completare.' : '');
  } catch (e) { toast('IA non riuscita: ' + e.message); }
  finally { b.disabled = false; b.textContent = 'Riscrivi con la mia IA'; }
};

/* ---------- piano per farti trovare ---------- */
const PIANO = [
  ['servizi', 'Aggiungi al sito una pagina "Servizi"', 'Cosa fai (prototipi, gameplay, VR/AR, tool per l\'editor, giochi per eventi e aziende), per chi, come lavori e un pulsante "Chiedi un preventivo" ben visibile in home. Un sito che è solo un CV parla a chi assume, non a chi commissiona un lavoro.'],
  ['itch', 'Metti i tuoi giochi giocabili su itch.io', 'Unity esporta per il web (WebGL): un cliente che prova un gioco nel browser si convince più di qualunque CV. Collega le pagine itch dal sito.', 'https://itch.io/game/new'],
  ['linkedin', 'Aggiorna il titolo di LinkedIn', 'Per esempio "Freelance Game Developer · Unity & Unreal Engine", e attiva la sezione "Servizi" del profilo, così compari nelle ricerche di chi cerca un fornitore.', 'https://www.linkedin.com/in/'],
  ['malt', 'Crea il profilo su Malt', 'La piattaforma di freelance più usata dalle aziende italiane ed europee. Inserisci tariffa, progetti e parole chiave (Unity, Unreal Engine, C#, C++, VR).', 'https://www.malt.it'],
  ['upwork', 'Profilo su Upwork o Fiverr con 2-3 offerte fisse', 'Pacchetti chiari a prezzo fisso: "prototipo giocabile della tua idea", "tool per l\'editor su misura", "bug fixing e ottimizzazione". I primi lavori servono soprattutto per le recensioni.', 'https://www.upwork.com'],
  ['jam', 'Partecipa a una game jam al mese', 'Ogni jam ti lascia un gioco finito da mostrare e contatti con altri sviluppatori, che spesso passano lavori che non riescono a seguire.', 'https://itch.io/jams'],
  ['studi', 'Scrivi a 5 studi o agenzie a settimana', 'Parti dai soci IIDEA e dalle agenzie di comunicazione o di eventi della tua zona, che spesso cercano chi faccia advergame, VR o installazioni. Usa il messaggio "Primo contatto" e personalizzalo.', 'https://iideassociation.com'],
  ['community', 'Fatti vedere nelle community', 'Discord di Unity e Unreal, gruppi indie italiani, r/gameDevClassifieds. Rispondi alle domande e mostra il tuo lavoro: chi aiuta viene ricordato quando serve qualcuno.', 'https://www.reddit.com/r/gameDevClassifieds/'],
  ['devlog', 'Pubblica un devlog ogni 2 settimane', 'Un video breve o un post su LinkedIn e YouTube con quello che stai costruendo (un sistema di IA, uno shader, un tool). Se hai già un canale, usalo con costanza.'],
  ['referenze', 'Chiedi una referenza a ogni cliente', 'A fine lavoro usa il messaggio "Chiedere una referenza": due righe di un cliente valgono più di ogni descrizione di te stesso.'],
];
let pianoFatto = store.get('piano', {});
function renderPiano() {
  const n = PIANO.filter(([k]) => pianoFatto[k]).length;
  $('#piano').innerHTML = `<div class="prog"><span style="width:${n / PIANO.length * 100}%"></span></div><div class="muted" style="font-size:13px;margin-bottom:6px">${n} di ${PIANO.length} fatti</div>` +
    PIANO.map(([k, t, d, url]) => `<label class="todo ${pianoFatto[k] ? 'fatto' : ''}" style="margin:0;color:var(--ink);font-size:14px">
      <input type="checkbox" data-p="${k}" ${pianoFatto[k] ? 'checked' : ''}>
      <span class="t"><b>${t}</b><span class="muted">${d}</span>${url ? ` <a href="${url}" target="_blank" rel="noopener">Apri</a>` : ''}</span></label>`).join('');
  $('#piano').querySelectorAll('[data-p]').forEach(x => x.onchange = () => { pianoFatto[x.dataset.p] = x.checked; store.set('piano', pianoFatto); renderPiano(); });
}

/* ---------- tutto insieme ---------- */
function renderClienti() {
  const opts = clienti.filter(c => c.stato !== 'perso').map(c => `<option value="${c.id}">${esc(nomeCli(c))}</option>`).join('');
  const selP = $('#pvCliente').value, selM = $('#msgCli').value;
  $('#pvCliente').innerHTML = `<option value="">— contatto —</option>` + opts; $('#pvCliente').value = selP;
  $('#msgCli').innerHTML = `<option value="">(nessuno in particolare)</option>` + opts; $('#msgCli').value = selM;
  if ($('#pvCliente').value !== selP) $('#pvCliente').value = '';
  if ($('#msgCli').value !== selM) $('#msgCli').value = '';
  renderStats(); renderOggi(); renderCliLista(); renderPreventivo(); renderPiano();
  if (![$('#msgTesto'), $('#msgTestoEn')].includes(document.activeElement)) scriviMsg();
}
onTab.clienti = renderClienti;
aggiornaBadge();
