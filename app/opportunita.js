/* Annunci trovati per te: l'app controlla da sola le bacheche pubbliche e filtra per parole chiave */
const OGNI_ORE = 6; // Remotive chiede al massimo 4 letture al giorno
const PAROLE_STD = 'unity, unreal, game developer, gameplay programmer, gamedev, game programmer, vr developer, c# developer';
const ESCLUDI_STD = 'unity catalog, databricks, joins the, seeking work, for hire, teacher, sound designer, 3d artist, 2d artist, tester, internship, tutor, instructor, to teach, godot, animator, art director';
let opp = store.get('opp', { annunci: [], stato: {}, quando: null, visti: {} });
opp.visti ||= {};

const listaParole = id => $(id).value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const reParola = p => new RegExp(`(^|[^\\p{L}\\p{N}])(${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}\\p{N}])`, 'giu');
function corrispondenze(a) {
  const t = (a.titolo + '\n' + a.testo).toLowerCase();
  if (listaParole('#oppEscludi').some(p => reParola(p).test(t))) return [];
  return listaParole('#oppParole').filter(p => reParola(p).test(t));
}
const filtrati = () => opp.annunci
  .map(a => ({ ...a, parole: corrispondenze(a) }))
  .filter(a => a.parole.length && opp.visti[a.id] !== 'scartato' && opp.visti[a.id] !== 'aggiunto')
  .map(a => ({ ...a, punti: pertinenza(a) }))
  .sort((a, b) => b.punti - a.punti || b.data.localeCompare(a.data));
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
  ['freelance', 'Freelance e contratti', a => /contract|freelanc|part.?time|temporary/i.test(a.tipo || '') ||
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
  $('#oppStato').textContent = opp.quando
    ? `Ultimo controllo ${new Date(opp.quando).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}${errori.length ? ` · non raggiungibili: ${errori.map(e => e[0]).join(', ')}` : ''}`
    : 'Mai controllato';
  $('#oppLista').innerHTML = l.slice(0, 30).map(a => `<div class="opp ${opp.visti[a.id] ? '' : 'nuovo'}" data-id="${esc(a.id)}">
      <div class="top"><span class="tt">${etichette(a)}${evidenzia(a.titolo, a.parole)}</span><span class="meta">${fa(a.data)}</span></div>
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
  store.set('opp', opp);
};

async function cercaOpp(manuale = false) {
  if (!window.api?.cercaOpportunita) { if (manuale) alert("La ricerca degli annunci funziona nell'app desktop."); return; }
  if (manuale && opp.quando && Date.now() - new Date(opp.quando) < 60 * 60e3) {
    toast("Ho controllato meno di un'ora fa: riprova più tardi"); return;
  }
  const b = $('#oppCerca'); b.disabled = true; b.textContent = 'Cerco…';
  try {
    const prima = oppNuovi();
    const r = await window.api.cercaOpportunita();
    if (r.errore) throw new Error(r.errore);
    opp.annunci = r.annunci.filter(a => corrispondenze(a).length); opp.stato = r.stato; opp.quando = r.quando;
    salvaOpp(); renderOpp(); aggiornaBadge();
    const nuovi = oppNuovi() - prima;
    if (nuovi > 0 && !manuale && document.hidden !== false) {
      try { new Notification('Partita IVA facile', { body: `${nuovi} ${nuovi === 1 ? 'nuovo annuncio' : 'nuovi annunci'} per te` }).onclick = () => vaiTab('clienti'); } catch (_) {}
    }
    if (manuale) toast(nuovi > 0 ? `${nuovi} annunci nuovi` : 'Nessun annuncio nuovo');
  } catch (e) {
    if (manuale) toast('Ricerca non riuscita: ' + e.message);
  } finally { b.disabled = false; b.textContent = 'Cerca ora'; }
}
$('#oppCerca').onclick = () => cercaOpp(true);

{ const s = store.get('oppParole', null); $('#oppParole').value = s?.parole ?? PAROLE_STD; $('#oppEscludi').value = s?.escludi ?? ESCLUDI_STD; }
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
