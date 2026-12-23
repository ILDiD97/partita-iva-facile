/* Licenze: chi può ricevere gli aggiornamenti delle tue app (archivio in src/licenze.js) */
let lic = { app: [], licenze: [], versioni: [] };
let licAperta = null; // id della licenza nel modulo ('' = nuova)

async function licFai(azione, dati, messaggio) {
  const r = await window.api.licenze(azione, dati);
  if (r.errore) { alert(r.errore); return false; }
  lic = r; renderLicenze();
  if (messaggio) toast(messaggio);
  return true;
}
const licApp = id => lic.app.find(a => a.id === id)?.nome || id;
const licCliente = l => { const c = clienti.find(x => x.id === l.clienteId); return c ? nomeCli(c) : l.cliente; };
const licStato = l => l.stato !== 'attiva' ? ['Sospesa', 'late'] : l.scadenza && l.scadenza < oggiIso() ? ['Scaduta', 'soon'] : ['Attiva', 'paid'];
const licOpzioniApp = sel => lic.app.map(a => `<option value="${esc(a.id)}" ${a.id === sel ? 'selected' : ''}>${esc(a.nome)}</option>`).join('');

function renderLicenze() {
  const q = $('#licCerca').value.trim().toLowerCase();
  const lista = lic.licenze.filter(l => !q || `${licCliente(l)} ${licApp(l.app)} ${l.chiave}`.toLowerCase().includes(q))
    .sort((a, b) => licCliente(a).localeCompare(licCliente(b)) || licApp(a.app).localeCompare(licApp(b.app)));
  $('#licLista').innerHTML = lista.map(l => {
    const [testo, colore] = licStato(l);
    return `<div class="cli" data-lic="${esc(l.id)}">
      <div class="top"><span class="nm">${esc(licCliente(l))} — ${esc(licApp(l.app))}</span><span class="pill ${colore}">${testo}</span></div>
      <div class="meta">${l.scadenza ? 'Scade il ' + dataIt(l.scadenza) : 'Senza scadenza'} · ${l.pc.length} di ${l.maxPc} PC${l.canale === 'prova' ? ' · riceve le versioni di prova' : ''}</div>
      <div style="margin:6px 0"><button class="copy" data-fai="copia" title="Copia la chiave">${esc(l.chiave)}</button></div>
      ${l.pc.map(p => `<div class="meta">${esc(p.nome)} · versione ${esc(p.versione || '?')} · ultimo avvio ${new Date(p.ultimo).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}
        <button class="btn ghost small" data-fai="togliPc" data-pc="${esc(p.id)}">Togli</button></div>`).join('')}
      <div class="flex" style="margin-top:6px">
        <button class="btn ghost small" data-fai="modifica">Modifica</button>
        <button class="btn ghost small" data-fai="stato">${l.stato === 'attiva' ? 'Sospendi' : 'Riattiva'}</button>
        <button class="btn danger small" data-fai="elimina" style="margin-left:auto">Elimina</button>
      </div></div>`;
  }).join('') || `<p class="muted">${lic.licenze.length ? 'Nessuna licenza trovata.' : lic.app.length ? 'Nessuna licenza: creane una per il primo cliente.' : 'Per iniziare aggiungi la tua prima app.'}</p>`;

  $('#licApp').innerHTML = lic.app.map(a => {
    const v = lic.versioni.filter(x => x.app === a.id).sort((x, y) => y.versione.localeCompare(x.versione, undefined, { numeric: true }));
    return `<div class="cli"><div class="top"><span class="nm">${esc(a.nome)}</span><button class="btn danger small" data-eliminaapp="${esc(a.id)}">Elimina</button></div>
      ${v.map(x => `<div class="meta">${esc(x.versione)} · ${x.per === 'prova' ? 'solo licenze di prova' : 'per tutti'} · ${dataIt(x.data)}
        ${x.per === 'prova' ? `<button class="btn ghost small" data-atutti="${esc(a.id)}|${esc(x.versione)}">Dai a tutti</button>` : ''}
        <button class="btn ghost small" data-ritira="${esc(a.id)}|${esc(x.versione)}">Ritira</button></div>`).join('') || '<div class="meta">Nessuna versione segnata.</div>'}</div>`;
  }).join('');
  const scelta = $('#licVerApp').value;
  $('#licVerApp').innerHTML = licOpzioniApp(scelta);
  $('#licVerBox').hidden = !lic.app.length;
  $('#licNuova').disabled = !lic.app.length;
}

$('#licLista').onclick = async e => {
  const b = e.target.closest('[data-fai]'); if (!b) return;
  const l = lic.licenze.find(x => x.id === b.closest('[data-lic]').dataset.lic), nome = licCliente(l);
  switch (b.dataset.fai) {
    case 'copia': return copia(l.chiave);
    case 'modifica': return apriLic(l.id);
    case 'togliPc': return licFai('togliPc', { id: l.id, pc: b.dataset.pc }, 'PC tolto: il posto è libero');
    case 'stato':
      return l.stato === 'attiva' ? licFai('stato', { id: l.id, stato: 'sospesa' }, `${nome}: licenza sospesa`) : licFai('stato', { id: l.id, stato: 'attiva' }, `${nome}: licenza riattivata`);
    case 'elimina':
      if (confirm(`Eliminare la licenza di ${nome} per ${licApp(l.app)}?\n\nLa chiave smette di funzionare per sempre. Per fermarla solo per un po' usa Sospendi.`) && await licFai('elimina', { id: l.id }, 'Licenza eliminata') && licAperta === l.id) chiudiLic();
  }
};
$('#licApp').onclick = e => {
  const d = e.target.dataset, coppia = s => { const [app, versione] = s.split('|'); return { app, versione }; };
  if (d.atutti) licFai('pubblica', { ...coppia(d.atutti), per: 'tutti' }, 'Versione disponibile per tutti');
  if (d.ritira) licFai('ritira', coppia(d.ritira), 'Versione ritirata');
  if (d.eliminaapp && confirm(`Eliminare ${licApp(d.eliminaapp)} e le sue versioni da questo elenco?`)) licFai('eliminaApp', { id: d.eliminaapp });
};

function apriLic(id) {
  licAperta = id;
  const l = lic.licenze.find(x => x.id === id) || { maxPc: 1, app: lic.app[0]?.id };
  const ed = $('#licEditor');
  ed.style.display = 'block';
  ed.innerHTML = `<div class="cli" style="border-color:var(--accent)">
    <label for="leCliente">Cliente (scegli un contatto o scrivi un nome)</label>
    <input id="leCliente" list="leContatti" value="${esc(id ? licCliente(l) : '')}" autocomplete="off">
    <datalist id="leContatti">${clienti.map(c => `<option value="${esc(nomeCli(c))}"></option>`).join('')}</datalist>
    <div class="row2">
      <div><label for="leApp">App</label><select id="leApp">${licOpzioniApp(l.app)}</select></div>
      <div><label for="leMax">Su quanti PC</label><input id="leMax" type="number" min="1" max="999" value="${l.maxPc}"></div>
    </div>
    <label for="leScad">Scadenza (vuota = senza scadenza)</label><input id="leScad" type="date" value="${esc(l.scadenza)}">
    <label class="chk"><input type="checkbox" id="leProva" ${l.canale === 'prova' ? 'checked' : ''}> Riceve in anticipo le versioni di prova</label>
    <div class="flex" style="margin-top:10px"><button class="btn" id="leSalva">${id ? 'Salva' : 'Crea licenza'}</button><button class="btn ghost" id="leAnnulla">Annulla</button></div></div>`;
  $('#leAnnulla').onclick = chiudiLic;
  $('#leSalva').onclick = async () => {
    const cliente = $('#leCliente').value.trim();
    // se il nome non è cambiato resta lo stesso contatto, anche quando ce ne sono due uguali
    const contatto = id && cliente === licCliente(l) ? l.clienteId : clienti.find(c => nomeCli(c) === cliente)?.id;
    if (await licFai('salva', {
      id, cliente, clienteId: contatto, app: $('#leApp').value, scadenza: $('#leScad').value,
      maxPc: $('#leMax').value, canale: $('#leProva').checked ? 'prova' : 'tutti',
    }, id ? 'Licenza salvata' : 'Licenza creata: clicca la chiave per copiarla')) chiudiLic();
  };
  $('#leCliente').focus();
}
function chiudiLic() { licAperta = null; $('#licEditor').style.display = 'none'; $('#licEditor').innerHTML = ''; }

$('#licNuova').onclick = () => apriLic('');
$('#licCerca').oninput = renderLicenze;
$('#licAppAggiungi').onclick = async () => { if (await licFai('aggiungiApp', { nome: $('#licAppNome').value }, 'App aggiunta')) $('#licAppNome').value = ''; };
$('#licVerAggiungi').onclick = async () => {
  if (await licFai('pubblica', { app: $('#licVerApp').value, versione: $('#licVer').value.trim(), per: $('#licVerPer').value }, 'Versione segnata')) $('#licVer').value = '';
};
$('#licProva').onclick = async () => {
  const r = await window.api.licenze('verifica', { chiave: $('#licProvaChiave').value });
  $('#licProvaRis').innerHTML = r.ok
    ? `<div class="note good">Chiave valida: ${esc(r.cliente)}, ${esc(licApp(r.app))}. ${r.versione ? `Riceve la versione ${esc(r.versione)}.` : 'Nessuna versione da scaricare.'}</div>`
    : `<div class="note bad">${esc(r.errore || r.motivo)} Nessun aggiornamento.</div>`;
};
onTab.licenze = () => licFai('dati');
