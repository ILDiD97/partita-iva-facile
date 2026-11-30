/* Clienti: contatti, promemoria, preventivi collegati alle tasse, messaggi pronti, piano */
let clienti = store.get('clienti', []);
let cliAperto = null; // id del contatto nell'editor ('' = nuovo)
const salvaClienti = () => { store.set('clienti', clienti); aggiornaBadge(); };

const STATI = {
  nuovo: 'Da contattare', contattato: 'Contattato', trattativa: 'In trattativa',
  preventivo: 'Preventivo inviato', vinto: 'Lavoro confermato', perso: 'Perso / non ora',
};
const CANALI = ['LinkedIn', 'Upwork', 'Fiverr', 'Malt', 'itch.io', 'Discord', 'Game jam', 'Passaparola', 'Email diretta', 'Il mio sito', 'Evento / fiera', 'Mastodon', 'Hacker News', 'Remotive', 'Remote OK', 'We Work Remotely', 'Altro'];
const CANALI_EN = ['Upwork', 'Fiverr', 'Mastodon', 'Hacker News', 'Remotive', 'Remote OK', 'We Work Remotely'];
const attivo = c => c.stato !== 'vinto' && c.stato !== 'perso';
const oggiIso = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const traGiorni = n => { const d = new Date(); d.setDate(d.getDate() + n); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const quando = g => g < 0 ? `in ritardo di ${-g} ${g === -1 ? 'giorno' : 'giorni'}` : g === 0 ? 'oggi' : g === 1 ? 'domani' : `fra ${g} giorni`;
const nomeCli = c => c.nome + (c.azienda ? ` (${c.azienda})` : '');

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
// Messaggi completi, senza parti da riempire: usano i tuoi dati (inseriti una volta) e quelli del contatto.
const PROFILO_IDS = ['ioNome', 'ioSito', 'ioEmail', 'ioCosa', 'ioCosaEn'];
{ const s = store.get('profilo', null); if (s) PROFILO_IDS.forEach(id => { if (s[id]) $('#' + id).value = s[id]; }); }
const profilo = () => ({
  nome: $('#ioNome').value.trim(), sito: $('#ioSito').value.trim(), email: $('#ioEmail').value.trim(),
  cosa: $('#ioCosa').value.trim() || 'sviluppo di videogiochi', cosaEn: $('#ioCosaEn').value.trim() || 'game development',
});
PROFILO_IDS.forEach(id => $('#' + id).addEventListener('input', () => { store.set('profilo', Object.fromEntries(PROFILO_IDS.map(k => [k, $('#' + k).value]))); scriviMsg(); }));

// "Ciao Marco," ma non con un nome utente tipo mario@mastodon.social o con il nome della bacheca
const nomeVero = c => c.nome && !/[@/]/.test(c.nome) && !CANALI.includes(c.nome) ? c.nome.split(' ')[0] : '';
const ciao = c => nomeVero(c) ? `Ciao ${nomeVero(c)},` : 'Ciao,';
const hi = c => nomeVero(c) ? `Hi ${nomeVero(c)},` : 'Hi there,';
const firma = io => [io.nome, io.sito, io.email].filter(Boolean).join('\n');
const annuncio = c => (c.note || '').split('\n')[0].trim().replace(/[.!:]+$/, '').slice(0, 90);
const entro = n => new Date(traGiorni(n) + 'T00:00:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const dove = io => io.sito ? `\nQui trovi i miei progetti e i servizi che offro: ${io.sito}\n` : '';

const MESSAGGI = {
  primo: ['Primo contatto a uno studio o agenzia', (c, io) =>
`${ciao(c)}

sono ${io.nome ? io.nome + ', game developer freelance' : 'un game developer freelance'}: mi occupo di ${io.cosa}.

${c.azienda ? `Seguo i lavori di ${c.azienda} e mi piacerebbe collaborare con voi.` : 'Mi piacerebbe collaborare con voi.'} Se vi capita di avere picchi di lavoro o progetti da prototipare in fretta, posso darvi una mano come supporto esterno: gameplay, IA dei nemici, generazione procedurale, VR/AR, multiplayer, tool per l'editor e ottimizzazione.
${dove(io)}
Ti va una chiamata di 15 minuti nelle prossime settimane per capire se posso esservi utile?

Grazie e buon lavoro,
${firma(io)}`],
  risposta: ['Risposta a chi ti ha chiesto un lavoro', (c, io) =>
`${ciao(c)}

grazie per avermi scritto! Il progetto mi interessa. Per prepararti un preventivo preciso mi servono alcune informazioni:

1. Su quali piattaforme deve girare (PC, console, mobile, VR)?
2. Hai già un documento di design, delle reference o degli asset grafici?
3. Entro quando ti serve una prima versione giocabile, e la consegna finale?
4. Hai un budget indicativo in mente?

Se preferisci ne parliamo in una breve chiamata: dimmi tu quando ti è comodo.

A presto,
${firma(io)}`],
  followup: ['Follow-up dopo qualche giorno di silenzio', (c, io) =>
`${ciao(c)}

ti riscrivo per sapere se hai avuto modo di leggere il mio messaggio. So che i periodi sono pieni, quindi nessuna fretta: se ora non è il momento, dimmelo pure e ti ricontatto più avanti.
${dove(io)}
Buona giornata,
${firma(io)}`],
  preventivo: ['Invio del preventivo', (c, io) =>
`${ciao(c)}

come d'accordo ti mando il preventivo per il progetto${c.valore ? ` (${eur(+c.valore)})` : ''}. Ho diviso il lavoro in tappe, con una prima versione giocabile da provare presto, così puoi vedere i progressi e correggere la rotta prima che costi caro.

Il preventivo è valido 30 giorni. Se qualcosa non torna o vuoi ridurre il perimetro per stare in un budget diverso, ne parliamo volentieri.

Grazie,
${firma(io)}`],
  sollecito: ['Chiedere risposta a un preventivo', (c, io) =>
`${ciao(c)}

ti scrivo per sapere se hai avuto modo di valutare il preventivo. Se ci sono dubbi su tempi, costi o su cosa è incluso, posso adattarlo o spiegarti meglio le singole voci.

Per organizzare il calendario dei prossimi mesi mi servirebbe una risposta entro ${entro(7)}: dopo quella data non posso garantire gli stessi tempi di consegna.

Grazie,
${firma(io)}`],
  referenza: ['Chiedere una referenza a un cliente soddisfatto', (c, io) =>
`${ciao(c)}

è stato un piacere lavorare con ${c.azienda || 'te'}! Avrei due piccole richieste:

1. Mi scriveresti due righe su com'è andata, da mettere nel mio portfolio e su LinkedIn?
2. Se conosci qualcuno che potrebbe aver bisogno di uno sviluppatore di videogiochi, mi faresti il suo nome?

In ogni caso resto disponibile per le prossime versioni del progetto.

Grazie ancora,
${firma(io)}`],
  upwork: ['Risposta a un annuncio (in inglese)', (c, io) =>
`${hi(c)}

I read your post${annuncio(c) ? ` "${annuncio(c)}"` : ''} and I'd be glad to help. I'm a freelance game developer: ${io.cosaEn}. I've worked on PC, console, mobile and VR/AR projects, covering gameplay, enemy AI, procedural generation, multiplayer and editor tools.

How I would approach it:
1. A short call or chat to agree on scope, priorities and deadline.
2. A first playable build within 1–2 weeks, so you can see progress early.
3. Regular builds until delivery, then the full source project and documentation.
${io.sito ? `\nPortfolio and services: ${io.sito}\n` : ''}
Could you tell me your timeline and whether you already have art assets or a design document? Then I'll send you a precise estimate.

Best regards,
${firma(io)}`],
  followupEn: ['Follow-up (in inglese)', (c, io) =>
`${hi(c)}

I'm following up on my message${annuncio(c) ? ` about "${annuncio(c)}"` : ''}. If the role is still open I'd be happy to have a quick chat; if you've already found someone, no worries, and good luck with the project!
${io.sito ? `\nPortfolio: ${io.sito}\n` : ''}
Best regards,
${firma(io)}`],
};
$('#msgTipo').innerHTML = Object.entries(MESSAGGI).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('');
const inglese = c => CANALI_EN.includes(c.canale);
const suggerito = c => inglese(c)
  ? (c.stato === 'nuovo' ? 'upwork' : c.stato === 'vinto' ? 'referenza' : 'followupEn')
  : (c.stato === 'nuovo' ? 'primo' : c.stato === 'preventivo' ? 'sollecito' : c.stato === 'vinto' ? 'referenza' : c.stato === 'trattativa' ? 'preventivo' : 'followup');
function scriviMsg() {
  const c = clienti.find(x => x.id === $('#msgCli').value) || { nome: '', azienda: '' };
  const io = profilo();
  $('#msgTesto').value = MESSAGGI[$('#msgTipo').value][1](c, io);
  const manca = !io.nome || !io.sito;
  $('#msgProfilo').style.display = manca ? 'block' : 'none';
  if (manca) $('#msgDati').open = true;
}
function preparaMsg(id) {
  const c = clienti.find(x => x.id === id); if (!c) return;
  $('#msgCli').value = id; $('#msgTipo').value = suggerito(c);
  scriviMsg(); $('#msgTesto').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
$('#msgTipo').onchange = scriviMsg; $('#msgCli').onchange = scriviMsg;
$('#msgCopia').onclick = () => copia($('#msgTesto').value);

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
  if (!$('#msgTesto').value || document.activeElement !== $('#msgTesto')) scriviMsg();
}
onTab.clienti = renderClienti;
aggiornaBadge();
