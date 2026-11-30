/* I miei F24: elenco, modifica e importazione dal PDF */
let f24 = store.get('f24', []);
let bozza = null; // F24 aperto nell'editor
const SEZ = ['Erario', 'INPS', 'Regioni', 'IMU/tributi locali'];
const salvaF24 = () => store.set('f24', f24);
const nuovoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const totali = x => {
  const d = x.righe.reduce((s, r) => s + (+r.debito || 0), 0), c = x.righe.reduce((s, r) => s + (+r.credito || 0), 0);
  return { d, c, saldo: Math.round((d - c) * 100) / 100 };
};
const giorni = d => { const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(d + 'T00:00:00') - t) / 864e5); };
const importoPerBanca = n => (+n || 0).toFixed(2).replace('.', ','); // senza separatore delle migliaia

/* ---------- import dal PDF ---------- */
function daModello(m, esito, i, n) {
  const base = esito.nomeFile.replace(/\.pdf$/i, '');
  return {
    id: nuovoId(), nome: n > 1 ? `${base} (${i + 1})` : base, scadenza: m.scadenza || '',
    cf: m.codiceFiscale || '', intestatario: [m.cognome, m.nome].filter(Boolean).join(' '),
    righe: m.righe, canale: m.canale || '', avvisi: m.avvisi || [], daPdf: true,
    pdf: { percorso: esito.percorso, url: esito.url, nomeFile: esito.nomeFile }, pagato: false,
  };
}
function gestisciEsito(esito) {
  if (!esito) return;
  if (esito.errore) { alert(esito.errore); return; }
  const nuovi = esito.modelli.map((m, i) => daModello(m, esito, i, esito.modelli.length));
  if (nuovi.length === 1) { apriEditor(nuovi[0], true); return; }
  f24.push(...nuovi); salvaF24(); renderLista();
  toast(`Importati ${nuovi.length} F24 dal PDF: controllali uno per uno`);
}
$('#importPdf').onclick = async () => {
  if (!window.api) { alert("L'importazione dei PDF funziona nell'app desktop (npm start)."); return; }
  gestisciEsito(await window.api.scegliPdf());
};
const drop = $('#drop');
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('over')));
drop.addEventListener('drop', async e => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (!file) return;
  if (!window.api) { alert("L'importazione dei PDF funziona nell'app desktop (npm start)."); return; }
  gestisciEsito(await window.api.leggiPdfTrascinato(file));
});
// evita che un PDF lasciato fuori dalla zona apra il file al posto dell'app
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => e.preventDefault());

/* ---------- editor ---------- */
function rowHtml(r = {}) {
  const v = k => esc(r[k] ?? '');
  return `<tr>
   <td><select data-k="sezione">${SEZ.map(s => `<option ${r.sezione === s ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
   <td><input data-k="codice" value="${v('codice')}" placeholder="es. 1792"><div class="hint" data-spiega>${esc(spiega(r.codice))}</div></td>
   <td><input data-k="ente" value="${v('ente')}"></td>
   <td><input data-k="matricola" value="${v('matricola')}"></td>
   <td><input data-k="rif" value="${v('rif')}" placeholder="es. 0101"></td>
   <td><input data-k="rifA" value="${v('rifA')}"></td>
   <td><input data-k="anno" value="${v('anno')}" placeholder="2025" style="width:70px"></td>
   <td><input data-k="debito" type="number" step="0.01" value="${r.debito || ''}" style="text-align:right"></td>
   <td><input data-k="credito" type="number" step="0.01" value="${r.credito || ''}" style="text-align:right"></td>
   <td><button class="btn danger small" data-del title="Elimina riga">✕</button></td></tr>`;
}
function leggiRighe() {
  return [...$('#edRows').querySelectorAll('tr')].map((tr, i) => {
    const o = { ...(bozza?.righe?.[tr.dataset.i] || {}) };
    tr.querySelectorAll('[data-k]').forEach(el => o[el.dataset.k] = el.type === 'number' ? (el.value === '' ? 0 : +el.value) : el.value.trim());
    return o;
  }).filter(r => r.codice || r.debito || r.credito);
}
function edTot() {
  const t = totali({ righe: leggiRighe() });
  $('#edTot').textContent = `Debito ${eur2(t.d)} € − Credito ${eur2(t.c)} € = Saldo ${eur2(t.saldo)} €`;
}
$('#edRows').addEventListener('input', e => {
  if (e.target.dataset.k === 'codice') e.target.parentElement.querySelector('[data-spiega]').textContent = spiega(e.target.value);
  edTot();
});
$('#edRows').addEventListener('click', e => { if (e.target.dataset.del !== undefined) { e.target.closest('tr').remove(); edTot(); } });
$('#addRow').onclick = () => $('#edRows').insertAdjacentHTML('beforeend', rowHtml({ sezione: 'Erario' }));

function apriEditor(x, nuovo = false) {
  bozza = x ? structuredClone(x) : { id: nuovoId(), righe: [], pagato: false };
  bozza._nuovo = nuovo || !x;
  vaiTab('f24');
  $('#edTitle').textContent = x?.daPdf && nuovo ? 'Controlla i dati letti dal PDF' : x ? 'Modifica F24' : 'Nuovo F24';
  $('#edNome').value = bozza.nome || ''; $('#edScad').value = bozza.scadenza || '';
  $('#edCf').value = bozza.cf || ''; $('#edIntest').value = bozza.intestatario || '';
  const righe = bozza.righe.length ? bozza.righe : [{ sezione: 'Erario' }];
  $('#edRows').innerHTML = righe.map(rowHtml).join('');
  [...$('#edRows').querySelectorAll('tr')].forEach((tr, i) => tr.dataset.i = i);
  const av = [];
  if (bozza.daPdf && nuovo) av.push(`<div class="note good">Ho letto ${bozza.righe.length} righe dal PDF. Confrontale con l'originale qui accanto, poi premi <b>Salva</b>.</div>`);
  (bozza.avvisi || []).forEach(a => av.push(`<div class="note warn">${esc(a)}</div>`));
  if (bozza.canale) av.push(`<div class="note info">Nota nel PDF: «Versare utilizzando: ${esc(bozza.canale)}»</div>`);
  $('#edAvvisi').innerHTML = av.join('');
  $('#edPdfBox').style.display = bozza.pdf ? 'block' : 'none';
  $('#edPdf').src = bozza.pdf ? bozza.pdf.url + '#toolbar=0&view=FitH' : 'about:blank';
  $('#editor').style.display = 'block'; edTot();
  $('#editor').scrollIntoView({ behavior: 'smooth' });
}
$('#addF24').onclick = () => apriEditor(null);
$('#cancelF24').onclick = () => { $('#editor').style.display = 'none'; bozza = null; };
$('#saveF24').onclick = () => {
  const x = { ...bozza, nome: $('#edNome').value.trim() || 'F24', scadenza: $('#edScad').value, cf: $('#edCf').value.trim().toUpperCase(), intestatario: $('#edIntest').value.trim(), righe: leggiRighe() };
  if (!x.scadenza) { alert('Inserisci la scadenza.'); return; }
  delete x._nuovo;
  const i = f24.findIndex(f => f.id === x.id);
  if (i >= 0) f24[i] = x; else f24.push(x);
  salvaF24(); $('#editor').style.display = 'none'; bozza = null; renderLista();
  toast('F24 salvato');
};

/* ---------- elenco ---------- */
function copyBtn(v, perCopia = v) { return v === '' || v == null ? '<span class="muted">—</span>' : `<button class="copy" data-c="${esc(perCopia)}" title="Clic per copiare">${esc(v)}</button>`; }
function statoPill(x) {
  const g = giorni(x.scadenza);
  return x.pagato ? `<span class="pill paid">Pagato${x.dataPag ? ' il ' + new Date(x.dataPag).toLocaleDateString('it-IT') : ''}</span>`
    : g < 0 ? `<span class="pill late">Scaduto da ${-g} giorni</span>`
    : g === 0 ? `<span class="pill late">Scade oggi</span>`
    : g <= 7 ? `<span class="pill soon">Tra ${g} giorni</span>` : `<span class="pill ok">Tra ${g} giorni</span>`;
}
function avvisiF24(x) {
  const t = totali(x), g = giorni(x.scadenza), out = [];
  if (t.c > 0) out.push(`Contiene compensazioni (importi a credito): probabilmente non si può pagare dall'home banking. Chiedi al commercialista di inviarlo lui.`);
  if (t.saldo === 0 && x.righe.length) out.push(`Il saldo è zero: un F24 "a zero" va inviato dai servizi dell'Agenzia delle Entrate, non dalla banca.`);
  if (!x.pagato && g < 0) out.push(`Scaduto: invece di pagarlo così, chiedi al commercialista l'F24 con ravvedimento operoso (sanzione ridotta + interessi).`);
  return out;
}
function renderLista() {
  const L = [...f24].sort((a, b) => (a.pagato - b.pagato) || a.scadenza.localeCompare(b.scadenza));
  if (!L.length) { $('#lista').innerHTML = `<div class="card muted">Nessun F24 ancora. Importa il PDF del commercialista o premi <b>+ A mano</b>.</div>`; return; }
  $('#lista').innerHTML = `<div class="card">` + L.map(x => {
    const t = totali(x);
    return `<div class="f24 ${x.pagato ? 'paid' : ''}">
      <div class="top"><div><b>${esc(x.nome)}</b> · <span class="muted">scadenza ${dataIt(x.scadenza)}</span>${x.daPdf ? ' · <span class="muted">dal PDF</span>' : ''}</div>
        <div class="flex">${statoPill(x)}<b style="font-size:18px">${eur2(t.saldo)} €</b></div></div>
      ${avvisiF24(x).map(a => `<div class="note ${/Scaduto/.test(a) ? 'bad' : 'warn'}">${a}</div>`).join('')}
      <details><summary>Righe del modello (clic su un valore per copiarlo)</summary>
       <div class="wrap"><table><tr><th>Sezione</th><th>Codice</th><th>Cosa paghi</th><th>Ente/sede</th><th>Matricola</th><th>Rif.</th><th>Anno</th><th class="n">Debito</th><th class="n">Credito</th></tr>
       ${x.righe.map(r => `<tr><td>${esc(r.sezione)}</td><td>${copyBtn(r.codice)}</td><td class="muted">${esc(spiega(r.codice) || '—')}</td><td>${copyBtn(r.ente)}</td><td>${copyBtn(r.matricola)}</td><td>${copyBtn([r.rif, r.rifA].filter(Boolean).join(' → '))}</td><td>${copyBtn(r.anno)}</td><td class="n">${r.debito ? copyBtn(eur2(r.debito), importoPerBanca(r.debito)) : '—'}</td><td class="n">${r.credito ? copyBtn(eur2(r.credito), importoPerBanca(r.credito)) : '—'}</td></tr>`).join('')}
       <tr class="tot"><td colspan="7">Saldo finale</td><td class="n" colspan="2">${copyBtn(eur2(t.saldo), importoPerBanca(t.saldo))}</td></tr></table></div>
      </details>
      <div class="flex">
        <button class="btn small" data-a="sim" data-id="${x.id}">Prova nel simulatore</button>
        ${x.pagato ? `<button class="btn ghost small" data-a="unpay" data-id="${x.id}">Segna come da pagare</button>` : `<button class="btn ghost small" data-a="pay" data-id="${x.id}">Segna come pagato</button>`}
        <button class="btn ghost small" data-a="edit" data-id="${x.id}">Modifica</button>
        <button class="btn danger small" data-a="del" data-id="${x.id}">Elimina</button>
      </div></div>`;
  }).join('') + `</div>`;
}
function segnaPagato(id, si = true) {
  const x = f24.find(f => f.id === id); if (!x) return;
  x.pagato = si; if (si) x.dataPag = new Date().toISOString(); else delete x.dataPag;
  salvaF24(); renderLista();
}
$('#lista').addEventListener('click', e => {
  const c = e.target.closest('.copy'); if (c) { copia(c.dataset.c); return; }
  const b = e.target.closest('[data-a]'); if (!b) return;
  const x = f24.find(f => f.id === b.dataset.id);
  if (b.dataset.a === 'pay') segnaPagato(x.id, true);
  if (b.dataset.a === 'unpay') segnaPagato(x.id, false);
  if (b.dataset.a === 'edit') apriEditor(x);
  if (b.dataset.a === 'sim') apriSimulatore(x.id);
  if (b.dataset.a === 'del') { if (!confirm("Eliminare questo F24 dall'elenco?")) return; f24 = f24.filter(f => f !== x); salvaF24(); renderLista(); }
});
$('#exportBtn').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(f24, null, 2)], { type: 'application/json' }));
  a.download = 'f24-backup.json'; a.click();
};
$('#importFile').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  f.text().then(t => { try { const d = JSON.parse(t); if (!Array.isArray(d)) throw 0; f24 = d; salvaF24(); renderLista(); toast('Backup importato'); } catch (_) { alert('File non valido.'); } });
};
onTab.f24 = renderLista;
renderLista();
