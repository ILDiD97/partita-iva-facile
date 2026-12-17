/* Utilità condivise da tutte le schede */
const $ = s => document.querySelector(s);
const eur = n => (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2 = n => (+n || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = n => (n * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%';
const num = id => Math.max(0, parseFloat($(id).value) || 0);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dataIt = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('it-IT') : '';
// modello di Ollama da usare: quello scelto, altrimenti un modello di testo adatto (non quelli per immagini o troppo piccoli)
function modelloAdatto(lista, pref) {
  if (lista.includes(pref)) return pref;
  const testo = lista.filter(m => !/vl[:\b]|vl$|vision|llava|minicpm-v|[:-](0\.\d+|1|2)b\b/i.test(m));
  const buoni = testo.length ? testo : lista;
  return buoni.find(m => /gemma|qwen|llama|mistral/i.test(m)) || buoni[0];
}
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 1800);
}
async function copia(testo) {
  try { window.api ? await window.api.copia(testo) : await navigator.clipboard.writeText(testo); toast(testo.length > 40 ? "Copiato negli appunti" : `Copiato: ${testo}`); }
  catch (e) { toast('Non riesco a copiare'); }
}

window.api?.versione().then(v => { $('#versione').textContent = ` · Versione ${v}`; });

/* ---------- schede ---------- */
const onTab = {};
function vaiTab(t) {
  document.querySelectorAll('#nav button').forEach(x => x.classList.toggle('on', x.dataset.t === t));
  document.querySelectorAll('section.tab').forEach(s => s.classList.toggle('on', s.id === 't-' + t));
  store.set('tab', t);
  onTab[t]?.();
}
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => vaiTab(b.dataset.t));

/* ---------- codici tributo ---------- */
const CODICI = {
  '1790': ['Erario', 'Imposta sostitutiva forfettario — 1° acconto'],
  '1791': ['Erario', 'Imposta sostitutiva forfettario — 2° acconto (o acconto unico)'],
  '1792': ['Erario', 'Imposta sostitutiva forfettario — saldo'],
  '4001': ['Erario', 'IRPEF — saldo'],
  '4033': ['Erario', 'IRPEF — 1° acconto'],
  '4034': ['Erario', 'IRPEF — 2° acconto (o acconto unico)'],
  '2521': ['Erario', 'Imposta di bollo fatture elettroniche — 1° trimestre'],
  '2522': ['Erario', 'Imposta di bollo fatture elettroniche — 2° trimestre'],
  '2523': ['Erario', 'Imposta di bollo fatture elettroniche — 3° trimestre'],
  '2524': ['Erario', 'Imposta di bollo fatture elettroniche — 4° trimestre'],
  '6099': ['Erario', 'IVA — saldo annuale'],
  '6031': ['Erario', 'IVA — 1° trimestre'],
  '6032': ['Erario', 'IVA — 2° trimestre'],
  '6033': ['Erario', 'IVA — 3° trimestre'],
  '6035': ['Erario', 'IVA — acconto di dicembre'],
  '1668': ['Erario', 'Interessi per pagamento a rate'],
  '1989': ['Erario', 'Interessi da ravvedimento IRPEF'],
  '8901': ['Erario', 'Sanzione da ravvedimento IRPEF'],
  '1991': ['Erario', 'Interessi da ravvedimento IVA'],
  '8904': ['Erario', 'Sanzione da ravvedimento IVA'],
  '3801': ['Regioni', 'Addizionale regionale IRPEF'],
  '3843': ['IMU/tributi locali', 'Addizionale comunale IRPEF — acconto'],
  '3844': ['IMU/tributi locali', 'Addizionale comunale IRPEF — saldo'],
  'P10': ['INPS', 'Contributi Gestione Separata professionisti'],
  'PXX': ['INPS', 'Contributi Gestione Separata professionisti'],
  'AF': ['INPS', 'Contributi fissi artigiani (sul minimale)'],
  'CF': ['INPS', 'Contributi fissi commercianti (sul minimale)'],
  'AP': ['INPS', 'Contributi artigiani sul reddito oltre il minimale'],
  'APR': ['INPS', 'Contributi artigiani sul reddito oltre il minimale'],
  'CP': ['INPS', 'Contributi commercianti sul reddito oltre il minimale'],
  'CPR': ['INPS', 'Contributi commercianti sul reddito oltre il minimale'],
};
for (let m = 1; m <= 12; m++) CODICI[String(6000 + m)] = ['Erario', `IVA — mensile, mese ${m}`];
const spiega = c => { const k = String(c || '').trim().toUpperCase(); return CODICI[k] ? CODICI[k][1] : ''; };

function renderCodici() {
  const q = $('#cerca').value.trim().toLowerCase();
  const rows = Object.entries(CODICI).filter(([k, [s, d]]) => !q || k.toLowerCase().includes(q) || d.toLowerCase().includes(q) || s.toLowerCase().includes(q))
    .sort((a, b) => a[1][0].localeCompare(b[1][0]) || a[0].localeCompare(b[0]));
  $('#codici').innerHTML = `<tr><th>Codice</th><th>Sezione</th><th>Cosa paghi</th></tr>` +
    (rows.map(([k, [s, d]]) => `<tr><td><b>${k}</b></td><td>${s}</td><td>${d}</td></tr>`).join('') ||
      `<tr><td colspan="3" class="muted">Non è nel mio elenco: cercalo sul sito dell'Agenzia delle Entrate o chiedi al commercialista.</td></tr>`);
}
$('#cerca').addEventListener('input', renderCodici);
renderCodici();
