/* Annunci trovati per te: l'app controlla da sola le bacheche pubbliche e filtra per parole chiave */
const OGNI_ORE = 6; // Remotive chiede al massimo 4 letture al giorno
const PAROLE_STD = 'unity, unreal, game developer, gameplay programmer, gamedev, game programmer, vr developer, c# developer';
const ESCLUDI_STD = 'unity catalog, databricks, joins the, seeking work, for hire, teacher, sound designer, 3d artist, 2d artist, tester, internship';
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
  .sort((a, b) => b.parole.length - a.parole.length || b.data.localeCompare(a.data));
function oppNuovi() { return filtrati().filter(a => !opp.visti[a.id]).length; }

function evidenzia(s, parole) {
  let h = esc(s);
  for (const p of parole) h = h.replace(reParola(esc(p)), '$1<mark>$2</mark>');
  return h;
}
const fa = d => { const g = -giorni(d.slice(0, 10)); return g <= 0 ? 'oggi' : g === 1 ? 'ieri' : `${g} giorni fa`; };

function renderOpp() {
  const l = filtrati();
  $('#oppNuovi').textContent = oppNuovi() || '';
  const errori = Object.entries(opp.stato || {}).filter(([, v]) => typeof v === 'string');
  $('#oppStato').textContent = opp.quando
    ? `Ultimo controllo ${new Date(opp.quando).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}${errori.length ? ` · non raggiungibili: ${errori.map(e => e[0]).join(', ')}` : ''}`
    : 'Mai controllato';
  $('#oppLista').innerHTML = l.slice(0, 30).map(a => `<div class="opp ${opp.visti[a.id] ? '' : 'nuovo'}" data-id="${esc(a.id)}">
      <div class="top"><span class="tt">${evidenzia(a.titolo, a.parole)}</span><span class="meta">${fa(a.data)}</span></div>
      <div class="corpo">${evidenzia(a.testo, a.parole)}</div>
      <div class="flex">
        <a class="btn small" href="${esc(a.url)}" target="_blank" rel="noopener" data-apri>Leggi su ${esc(a.fonte)}</a>
        <button class="btn ghost small" data-agg>Aggiungi ai contatti</button>
        <button class="btn ghost small" data-piu>Mostra tutto</button>
        <button class="btn danger small" data-no style="margin-left:auto">Non mi interessa</button>
      </div>
      <div class="hint">Fonte: <a href="${esc(a.fonteUrl)}" target="_blank" rel="noopener">${esc(a.fonte)}</a>${a.autore ? ' · ' + esc(a.autore) : ''}</div>
    </div>`).join('') ||
    `<p class="muted">${opp.quando ? 'Nessun annuncio nuovo con le tue parole chiave. Le bacheche di game dev si muovono lentamente: è normale trovarne pochi a settimana.' : 'Premi "Cerca ora" per il primo controllo.'}</p>`;
  if (l.length > 30) $('#oppLista').insertAdjacentHTML('beforeend', `<p class="hint">Altri ${l.length - 30} annunci: scarta quelli che non ti interessano per vederli.</p>`);

  $('#oppLista').querySelectorAll('.opp').forEach(el => {
    const a = l.find(x => x.id === el.dataset.id);
    const segna = v => { opp.visti[a.id] = v; salvaOpp(); renderOpp(); aggiornaBadge(); };
    el.querySelector('[data-apri]').addEventListener('click', () => { if (!opp.visti[a.id]) segna('letto'); });
    el.querySelector('[data-piu]').onclick = () => { el.classList.toggle('aperto'); if (!opp.visti[a.id]) segna('letto'); };
    el.querySelector('[data-no]').onclick = () => segna('scartato');
    el.querySelector('[data-agg]').onclick = () => {
      const c = {
        id: nuovoId(), creato: new Date().toISOString(), nome: a.autore || a.fonte, azienda: '', canale: a.fonte,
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
  ['LinkedIn: lavori Unity da remoto', 'https://www.linkedin.com/jobs/search/?keywords=unity%20developer&f_WT=2&sortBy=DD'],
  ['LinkedIn: contratti in Italia', 'https://www.linkedin.com/jobs/search/?keywords=unity%20OR%20unreal&location=Italia&f_JT=C&sortBy=DD'],
  ['Upwork: Unity e Unreal', 'https://www.upwork.com/nx/search/jobs/?q=unity%20OR%20unreal&sort=recency'],
  ['r/gameDevClassifieds', 'https://www.reddit.com/r/gameDevClassifieds/new/'],
  ['r/INAT', 'https://www.reddit.com/r/INAT/new/'],
  ['Work With Indies', 'https://www.workwithindies.com/'],
  ['Hitmarker', 'https://hitmarker.net/jobs'],
  ['Unreal Engine: Jobs', 'https://forums.unrealengine.com/search?q=job%20offering'],
];
$('#oppLink').innerHTML = RICERCHE.map(([t, u]) => `<a class="btn ghost small" href="${u}" target="_blank" rel="noopener">${t}</a>`).join('');

// controllo automatico: all'avvio e poi ogni ora verifica se sono passate 6 ore
const forseCerca = () => { if (!opp.quando || Date.now() - new Date(opp.quando) > OGNI_ORE * 3600e3) cercaOpp(false); };
setTimeout(forseCerca, 5000);
setInterval(forseCerca, 3600e3);
const renderClientiBase = renderClienti;
onTab.clienti = () => { renderClientiBase(); renderOpp(); };
renderOpp(); aggiornaBadge();
