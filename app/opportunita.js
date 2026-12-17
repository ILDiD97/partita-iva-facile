/* Annunci trovati per te: l'app controlla da sola le bacheche pubbliche e filtra per parole chiave */
const OGNI_ORE = 6; // Remotive chiede al massimo 4 letture al giorno
const PAROLE_STD = 'unity, unreal, game developer, gameplay programmer, gamedev, game programmer, vr developer, c# developer';
const ESCLUDI_STD = 'unity catalog, databricks, joins the, seeking work, for hire, teacher, sound designer, 3d artist, 2d artist, tester, internship, tutor, instructor, to teach, godot, animator, art director';
const SOGLIA = 60; // voto della IA da cui un annuncio merita una notifica
let opp = store.get('opp', { annunci: [], stato: {}, quando: null, visti: {}, voti: {} });
opp.visti ||= {}; opp.voti ||= {};
// la IA locale ha detto che è un'assunzione da dipendente o un post non pagato: con la P.IVA non serve
const nascostoIA = a => ['dipendente', 'non_lavoro'].includes(opp.voti[a.id]?.tipo) && opp.voti[a.id].voto < SOGLIA;
let mostraNascosti = false;

const listaParole = id => $(id).value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const reParola = p => new RegExp(`(^|[^\\p{L}\\p{N}])(${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}\\p{N}])`, 'giu');
function corrispondenze(a) {
  const t = (a.titolo + '\n' + a.testo).toLowerCase();
  if (listaParole('#oppEscludi').some(p => reParola(p).test(t))) return [];
  return listaParole('#oppParole').filter(p => reParola(p).test(t));
}
const candidati = () => opp.annunci
  .map(a => ({ ...a, parole: corrispondenze(a) }))
  .filter(a => a.parole.length && opp.visti[a.id] !== 'scartato' && opp.visti[a.id] !== 'aggiunto');
// prima il voto della IA (chi non l'ha ancora vale 50), poi la pertinenza delle parole chiave, poi i più recenti
const filtrati = () => candidati()
  .filter(a => mostraNascosti || !nascostoIA(a))
  .map(a => ({ ...a, punti: pertinenza(a), ia: opp.voti[a.id] }))
  .sort((a, b) => (b.ia?.voto ?? 50) - (a.ia?.voto ?? 50) || b.punti - a.punti || b.data.localeCompare(a.data));
// prima gli annunci per programmatori con le parole chiave nel titolo, poi quelli che le citano solo nel testo
function pertinenza(a) {
  const tit = a.titolo.toLowerCase();
  return a.parole.length + 3 * a.parole.filter(p => reParola(p).test(tit)).length +
    (/\b(programmer|developer|engineer|coder|sviluppatore|programmatore)\b/i.test(a.titolo) ? 3 : 0);
}
function oppNuovi() { return filtrati().filter(a => !opp.visti[a.id]).length; }

/* ---------- sezioni ---------- */
const testoA = a => a.titolo + '\n' + a.testo;
// true = puoi candidarti dall'Italia, false = riservato ad altri paesi, null = l'annuncio non lo dice
function apertoItalia(a) {
  if (Array.isArray(a.paesi)) return !a.paesi.length || a.paesi.includes('Italy');
  return /\b(italy|italia|europe|european union|emea|worldwide|anywhere|global(ly)?)\b/i.test(testoA(a)) ? true : null;
}
const SEZIONI = [
  ['tutti', 'Tutti', () => true],
  ['unity', 'Unity', a => /\bunity(3d)?\b/i.test(testoA(a))],
  ['unreal', 'Unreal', a => /\b(unreal|ue[45])\b/i.test(testoA(a))],
  ['vr', 'VR / AR', a => /\b(VR|AR|XR)\b/.test(testoA(a)) || /virtual reality|augmented reality|mixed reality|meta quest|oculus|vision pro/i.test(testoA(a))],
  ['freelance', 'Freelance e contratti', a => ['freelance', 'contratto'].includes(opp.voti[a.id]?.tipo) || /contract|freelanc|part.?time|temporary/i.test(a.tipo || '') ||
    /\b(freelanc\w*|contract(or)?|part[- ]time|paid project|commission(ed)?|short[- ]term|rev[- ]?share)\b/i.test(testoA(a))],
  ['italia', "Aperti all'Italia", a => apertoItalia(a) === true],
];
let vista = store.get('oppVista', { sez: 'tutti', fonte: '' });
const inSezione = (a, k) => (SEZIONI.find(x => x[0] === k) || SEZIONI[0])[2](a);
// disegna le sezioni (argomento) e i siti (fonte) con i conteggi; restituisce gli annunci da mostrare
function renderSezioni(l) {
  const fonti = [...new Set(l.map(a => a.fonte))].sort();
  if (vista.fonte && !fonti.includes(vista.fonte)) vista.fonte = '';
  const daFonte = l.filter(a => !vista.fonte || a.fonte === vista.fonte);
  $('#oppSezioni').innerHTML = !l.length ? '' : SEZIONI.map(([k, t]) => {
    const n = daFonte.filter(a => inSezione(a, k)).length;
    return `<button class="chip ${vista.sez === k ? 'on' : ''}" data-sez="${k}" ${n || k === vista.sez ? '' : 'disabled'}>${t}<span class="n">${n}</span></button>`;
  }).join('');
  const inSez = l.filter(a => inSezione(a, vista.sez));
  $('#oppFonti').innerHTML = fonti.length < 2 ? '' : [['', 'Tutti i siti'], ...fonti.map(f => [f, f])].map(([f, t]) => {
    const n = inSez.filter(a => !f || a.fonte === f).length;
    return `<button class="chip ${vista.fonte === f ? 'on' : ''}" data-fonte="${esc(f)}">${esc(t)}<span class="n">${n}</span></button>`;
  }).join('');
  const salva = () => { store.set('oppVista', vista); renderOpp(); };
  $('#oppSezioni').querySelectorAll('[data-sez]').forEach(b => b.onclick = () => { vista.sez = b.dataset.sez; salva(); });
  $('#oppFonti').querySelectorAll('[data-fonte]').forEach(b => b.onclick = () => { vista.fonte = b.dataset.fonte; salva(); });
  return inSez.filter(a => !vista.fonte || a.fonte === vista.fonte);
}
function etichette(a) {
  const t = SEZIONI.slice(1).filter(([k]) => k !== 'italia' && inSezione(a, k)).map(([, n]) => `<span class="tag">${n}</span>`);
  if (apertoItalia(a) === false) t.push(`<span class="tag no">Solo ${esc(a.paesi.slice(0, 3).join(', '))}${a.paesi.length > 3 ? '…' : ''}</span>`);
  return t.join('');
}

const TIPO_IA = { freelance: 'freelance', contratto: 'contratto', dipendente: 'assunzione', non_lavoro: 'non pagato', non_chiaro: 'tipo non chiaro' };
const votoHtml = v => !v ? '' : `<span class="voto ${v.voto >= 75 ? 'alto' : v.voto >= SOGLIA ? 'medio' : 'basso'}" title="Voto della tua IA locale">${v.voto}</span>`;
const motivoHtml = v => !v ? '' : `<div class="hint ia">IA: ${TIPO_IA[v.tipo]}${v.paga ? ' · ' + esc(v.paga) : ''}${v.motivo ? ' — ' + esc(v.motivo) : ''}</div>`;

function evidenzia(s, parole) {
  let h = esc(s);
  for (const p of parole) h = h.replace(reParola(esc(p)), '$1<mark>$2</mark>');
  return h;
}
const fa = d => { const g = -giorni(d.slice(0, 10)); return g <= 0 ? 'oggi' : g === 1 ? 'ieri' : `${g} giorni fa`; };

function renderOpp() {
  const tutti = filtrati(), l = renderSezioni(tutti);
  $('#oppNuovi').textContent = oppNuovi() || '';
  const errori = Object.entries(opp.stato || {}).filter(([, v]) => typeof v === 'string');
  $('#oppStato').textContent = (opp.quando
    ? `Ultimo controllo ${new Date(opp.quando).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}${errori.length ? ` · non raggiungibili: ${errori.map(e => e[0]).join(', ')}` : ''}`
    : 'Mai controllato') + (iaStato ? ' · ' + iaStato : '');
  $('#oppLista').innerHTML = l.slice(0, 30).map(a => `<div class="opp ${opp.visti[a.id] ? '' : 'nuovo'}" data-id="${esc(a.id)}">
      <div class="top"><span class="tt">${votoHtml(a.ia)}${etichette(a)}${evidenzia(a.titolo, a.parole)}</span><span class="meta">${fa(a.data)}</span></div>
      ${motivoHtml(a.ia)}
      <div class="corpo">${evidenzia(a.testo, a.parole)}</div>
      <div class="flex">
        <a class="btn small" href="${esc(a.url)}" target="_blank" rel="noopener" data-apri>Leggi su ${esc(a.fonte)}</a>
        <button class="btn ghost small" data-agg>Aggiungi ai contatti</button>
        <button class="btn ghost small" data-piu>Mostra tutto</button>
        <button class="btn danger small" data-no style="margin-left:auto">Non mi interessa</button>
      </div>
      <div class="hint">Fonte: <a href="${esc(a.fonteUrl)}" target="_blank" rel="noopener">${esc(a.fonte)}</a>${a.autore ? ' · ' + esc(a.autore) : ''}</div>
    </div>`).join('') ||
    `<p class="muted">${tutti.length ? 'Nessun annuncio in questa sezione.' : opp.quando ? 'Nessun annuncio nuovo con le tue parole chiave. Le bacheche di game dev si muovono lentamente: è normale trovarne pochi a settimana.' : 'Premi "Cerca ora" per il primo controllo.'}</p>`;
  const nascosti = candidati().filter(nascostoIA).length;
  if (nascosti) {
    $('#oppLista').insertAdjacentHTML('beforeend', `<p class="hint">${mostraNascosti ? 'Stai vedendo anche' : 'Nascosti'} ${nascosti} annunci che la IA considera assunzioni da dipendente o non pagati. <button class="btn ghost small" id="oppMostraNascosti">${mostraNascosti ? 'Nascondili' : 'Mostrali'}</button></p>`);
    $('#oppMostraNascosti').onclick = () => { mostraNascosti = !mostraNascosti; renderOpp(); };
  }
  if (l.length > 30) $('#oppLista').insertAdjacentHTML('beforeend', `<p class="hint">Altri ${l.length - 30} annunci: scegli una sezione o scarta quelli che non ti interessano per vederli.</p>`);

  $('#oppLista').querySelectorAll('.opp').forEach(el => {
    const a = l.find(x => x.id === el.dataset.id);
    const segna = v => { opp.visti[a.id] = v; salvaOpp(); renderOpp(); aggiornaBadge(); };
    el.querySelector('[data-apri]').addEventListener('click', () => { if (!opp.visti[a.id]) segna('letto'); });
    el.querySelector('[data-piu]').onclick = () => { el.classList.toggle('aperto'); if (!opp.visti[a.id]) segna('letto'); };
    el.querySelector('[data-no]').onclick = () => segna('scartato');
    el.querySelector('[data-agg]').onclick = () => {
      const c = {
        id: nuovoId(), creato: new Date().toISOString(), nome: a.autore || a.fonte, canale: a.fonte,
        // sulle bacheche di lavoro l'autore è l'azienda; su Mastodon e Hacker News è un nome utente
        azienda: ['Himalayas', 'Remotive', 'Remote OK'].includes(a.fonte) ? a.autore || '' : '', autoreAnnuncio: a.autore || a.fonte,
        stato: 'nuovo', link: a.url, valore: '', azione: "Rispondere all'annuncio", prossima: oggiIso(),
        note: `${a.titolo}\n\n${a.testo}`.slice(0, 1500),
      };
      clienti.push(c); salvaClienti(); segna('aggiunto'); renderClienti(); preparaMsg(c.id);
      toast('Aggiunto ai contatti: ti ho preparato la risposta');
    };
  });
}
const salvaOpp = () => {
  // tiene solo gli annunci che corrispondono e i "visti" ancora presenti, per non riempire la memoria
  const ids = new Set(opp.annunci.map(a => a.id));
  for (const k of Object.keys(opp.visti)) if (!ids.has(k) && opp.visti[k] !== 'aggiunto') delete opp.visti[k];
  for (const k of Object.keys(opp.voti)) if (!ids.has(k)) delete opp.voti[k];
  store.set('opp', opp);
};

/* ---------- voto della IA locale (Ollama) ---------- */
let iaStato = '', valutando = false;
const usaIA = () => !!window.api?.valutaIA && store.get('oppIA', true);
// modello scelto nella scheda messaggi, altrimenti il primo adatto; null se Ollama non c'è (in silenzio)
async function modelloIA() {
  const r = await window.api.modelliIA().catch(() => ({ errore: 1 }));
  if (r.errore || !r.modelli?.length) return null;
  return modelloAdatto(r.modelli, store.get('llm', {}).modello);
}
// dà un voto agli annunci che ancora non ce l'hanno, uno alla volta; restituisce false se la IA non è disponibile
async function valutaAnnunci() {
  if (!usaIA() || valutando) return false;
  const da = candidati().filter(a => !opp.voti[a.id]);
  if (!da.length) return true;
  valutando = true;
  try {
    const modello = await modelloIA();
    if (!modello) return false;
    const io = typeof profilo === 'function' ? profilo() : {};
    const prof = [io.cosa, 'Unity e Unreal Engine, C# e C++'].filter(Boolean).join('; ');
    for (let i = 0; i < da.length; i++) {
      iaStato = `${modello} valuta gli annunci ${i + 1}/${da.length}…`; renderOpp();
      const r = await window.api.valutaIA({ modello, annuncio: da[i], profilo: prof });
      if (r.errore) { if (/non risponde/i.test(r.errore)) return false; continue; }
      opp.voti[da[i].id] = r; salvaOpp();
    }
    return true;
  } finally { valutando = false; iaStato = ''; renderOpp(); aggiornaBadge(); }
}

async function cercaOpp(manuale = false) {
  if (!window.api?.cercaOpportunita) { if (manuale) alert("La ricerca degli annunci funziona nell'app desktop."); return; }
  if (manuale && opp.quando && Date.now() - new Date(opp.quando) < 60 * 60e3) {
    toast("Ho controllato meno di un'ora fa: riprova più tardi"); return;
  }
  const b = $('#oppCerca'); b.disabled = true; b.textContent = 'Cerco…';
  try {
    const prima = new Set(opp.annunci.map(a => a.id));
    const r = await window.api.cercaOpportunita();
    if (r.errore) throw new Error(r.errore);
    opp.annunci = r.annunci.filter(a => corrispondenze(a).length); opp.stato = r.stato; opp.quando = r.quando;
    salvaOpp(); renderOpp(); aggiornaBadge();
    b.disabled = false; b.textContent = 'Cerca ora';
    const nuovi = () => filtrati().filter(a => !prima.has(a.id) && !opp.visti[a.id]);
    if (manuale) toast(nuovi().length ? `${nuovi().length} annunci nuovi` : 'Nessun annuncio nuovo');
    // con la IA la notifica arriva dopo il voto e conta solo gli annunci che vale la pena leggere
    const conIA = await valutaAnnunci();
    const buoni = nuovi().filter(a => !conIA || !a.ia || a.ia.voto >= SOGLIA);
    if (buoni.length && !manuale && document.hidden !== false) {
      const txt = buoni.length === 1 ? `Nuovo annuncio: ${buoni[0].titolo}` : `${buoni.length} nuovi annunci per te${conIA ? ` (il migliore: ${buoni[0].ia?.voto ?? '?'}/100)` : ''}`;
      try { new Notification('Partita IVA facile', { body: txt }).onclick = () => vaiTab('clienti'); } catch (_) {}
    }
  } catch (e) {
    if (manuale) toast('Ricerca non riuscita: ' + e.message);
  } finally { b.disabled = false; b.textContent = 'Cerca ora'; }
}
$('#oppCerca').onclick = () => cercaOpp(true);

{ const s = store.get('oppParole', null); $('#oppParole').value = s?.parole ?? PAROLE_STD; $('#oppEscludi').value = s?.escludi ?? ESCLUDI_STD; }
if (!window.api?.valutaIA) $('#oppIA').closest('label').hidden = true;
$('#oppIA').checked = store.get('oppIA', true);
$('#oppIA').onchange = () => { store.set('oppIA', $('#oppIA').checked); renderOpp(); if ($('#oppIA').checked) valutaAnnunci(); };
['#oppParole', '#oppEscludi'].forEach(id => $(id).addEventListener('change', () => {
  store.set('oppParole', { parole: $('#oppParole').value, escludi: $('#oppEscludi').value });
  toast('Parole chiave salvate: valgono dal prossimo controllo'); renderOpp();
}));

const RICERCHE = [
  ['Lavoro in studio (dipendente o a contratto)', [
    ['LinkedIn: Unity da remoto', 'https://www.linkedin.com/jobs/search/?keywords=unity%20developer&f_WT=2&sortBy=DD'],
    ['LinkedIn: Unreal da remoto', 'https://www.linkedin.com/jobs/search/?keywords=unreal%20engine&f_WT=2&sortBy=DD'],
    ['LinkedIn: contratti in Italia', 'https://www.linkedin.com/jobs/search/?keywords=unity%20OR%20unreal&location=Italia&f_JT=C&sortBy=DD'],
    ['Indeed Italia', 'https://it.indeed.com/jobs?q=unity+OR+unreal&sort=date'],
    ['Hitmarker', 'https://hitmarker.net/jobs'],
    ['Work With Indies', 'https://www.workwithindies.com/'],
    ['GamesIndustry.biz Jobs', 'https://jobs.gamesindustry.biz/'],
  ]],
  ['Freelance e piccoli progetti', [
    ['Upwork: Unity e Unreal', 'https://www.upwork.com/nx/search/jobs/?q=unity%20OR%20unreal&sort=recency'],
    ['Freelancer: Unity', 'https://www.freelancer.com/jobs/unity-3d/'],
    ['Freelancer: Unreal', 'https://www.freelancer.com/jobs/unreal-engine/'],
    ['r/gameDevClassifieds', 'https://www.reddit.com/r/gameDevClassifieds/new/'],
    ['r/INAT', 'https://www.reddit.com/r/INAT/new/'],
  ]],
  ['Community e forum', [
    ['Unreal Engine: offerte', 'https://forums.unrealengine.com/search?q=job%20offering'],
    ['Unity Discussions: lavoro', 'https://discussions.unity.com/search?q=hiring'],
    ['itch.io: game jam', 'https://itch.io/jams'],
  ]],
];
$('#oppLink').innerHTML = RICERCHE.map(([g, l]) => `<div class="gruppo"><b>${g}</b><div class="flex">${l.map(([t, u]) =>
  `<a class="btn ghost small" href="${u}" target="_blank" rel="noopener">${t}</a>`).join('')}</div></div>`).join('');

// controllo automatico: all'avvio e poi ogni ora verifica se sono passate 6 ore
const forseCerca = () => { if (!opp.quando || Date.now() - new Date(opp.quando) > OGNI_ORE * 3600e3) cercaOpp(false); };
setTimeout(forseCerca, 5000);
setInterval(forseCerca, 3600e3);
const renderClientiBase = renderClienti;
onTab.clienti = () => { renderClientiBase(); renderOpp(); };
renderOpp(); aggiornaBadge();
setTimeout(valutaAnnunci, 15000); // annunci rimasti senza voto (app chiusa a metà, Ollama spento)
