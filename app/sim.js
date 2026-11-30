/* Simulatore: un telefono finto che ripercorre la compilazione dell'F24
   nell'app della banca, con i campi già pieni. Non esegue pagamenti. */
let sim = { id: null, step: 0 };

const simF24 = () => f24.find(f => f.id === sim.id);
const SEZ_INFO = {
  'Erario': 'Sezione Erario',
  'INPS': 'Sezione INPS',
  'Regioni': 'Sezione Regioni',
  'IMU/tributi locali': 'Sezione IMU e altri tributi locali',
};

function passi(x) {
  const sezioni = SEZ.filter(s => x.righe.some(r => r.sezione === s));
  return ['home', 'tipo', 'contribuente', ...sezioni.map(s => 'sez:' + s), 'riepilogo', 'conferma', 'fatto'];
}

// un campo: clic sul valore = copia, clic sul pallino = "fatto nella vera app"
function campo(key, label, valore, perCopia = valore) {
  if (valore === '' || valore == null) {
    return `<div class="sfield"><div class="l">${label}</div><div class="v" style="cursor:default"><span class="txt vuoto">lascia vuoto</span></div></div>`;
  }
  const fatto = simF24()?.simFatti?.[key];
  return `<div class="sfield ${fatto ? 'done' : ''}" data-key="${esc(key)}">
    <div class="l">${label}</div>
    <div class="v" data-copy="${esc(perCopia)}" title="Clic per copiare"><span class="txt">${esc(valore)}</span><span class="tick" data-tick title="Segna come inserito nell'app vera">${fatto ? '✓' : ''}</span></div>
  </div>`;
}
const imp = (key, label, n) => n ? campo(key, label, eur2(n) + ' €', importoPerBanca(n)) : '';

function chiaviCampi(x) {
  // tutti i campi con un valore: servono per la barra di avanzamento
  const k = [];
  if (x.cf) k.push('cf');
  x.righe.forEach((r, i) => {
    ['ente', 'codice', 'matricola', 'rif', 'rifA', 'anno'].forEach(f => { if (r[f]) k.push(`r${i}.${f}`); });
    if (r.debito) k.push(`r${i}.debito`); if (r.credito) k.push(`r${i}.credito`);
  });
  k.push('saldo', 'data');
  return k;
}

function schermata(x, p) {
  const t = totali(x);
  const head = (titolo, sotto, back = true) => `<div class="sbar"><span>9:41</span><span>▮▮▮ ◔</span></div>
    <div class="apphead">${back ? '<button class="back" data-nav="-1" aria-label="Indietro">‹</button>' : ''}<span class="t">${titolo}</span>${sotto ? `<div class="s">${sotto}</div>` : ''}</div>`;
  const foot = (avanti = 'Avanti', indietro = true) => `<div class="sfoot">${indietro ? '<button class="sec" data-nav="-1">Indietro</button>' : ''}<button class="pri" data-nav="1">${avanti}</button></div>`;

  if (p === 'home') {
    const nome = (x.intestatario || '').split(' ').slice(-1)[0] || '';
    return head(`Ciao${nome ? ' ' + nome.charAt(0) + nome.slice(1).toLowerCase() : ''}`, 'Conto corrente', false) +
      `<div class="sbody"><div class="scard"><h4>Saldo disponibile</h4><div style="font-size:24px;font-weight:700">•••• €</div></div>
       <div class="tip">Nell'app vera: apri la sezione dei <b>pagamenti</b> e cerca <b>F24</b>.</div>
       <div class="tiles">
        <div class="tile"><span class="ic">⇄</span>Bonifico</div>
        <div class="tile"><span class="ic">▤</span>Bollettino</div>
        <div class="tile go" data-nav="1"><span class="ic">🧾</span>F24</div>
        <div class="tile"><span class="ic">📱</span>Ricarica</div>
       </div></div>` + `<div class="sfoot"><button class="pri" data-nav="1">Apri F24</button></div>`;
  }
  if (p === 'tipo') {
    const avv = avvisiF24(x).filter(a => !/Scaduto/.test(a));
    return head('Pagamento F24', 'Scegli il modello') + `<div class="sbody">
      ${avv.map(a => `<div class="tip w">${a}</div>`).join('')}
      <div class="opt sel"><div><b>F24 Ordinario</b><div class="d">Il modello con le sezioni Erario, INPS, Regioni, IMU</div></div><span>✓</span></div>
      <div class="opt"><div><b>F24 Semplificato</b><div class="d">Solo se il PDF ha un'unica tabella con la colonna "Sezione"</div></div></div>
      <div class="opt"><div><b>F24 Elide</b><div class="d">Registro e locazioni: non è il tuo caso</div></div></div>
      <div class="tip">Il PDF del commercialista è un <b>F24 Ordinario</b>: scegli questo.</div>
      </div>` + foot();
  }
  if (p === 'contribuente') {
    return head('Contribuente', 'Dati di chi paga') + `<div class="sbody">
      <div class="tip">Di solito la banca li compila da sola con i dati del conto: controlla solo che il codice fiscale coincida.</div>
      <div class="scard">${campo('cf', 'Codice fiscale', x.cf)}
      ${x.intestatario ? `<div class="sfield"><div class="l">Cognome e nome</div><div class="v" style="cursor:default"><span class="txt">${esc(x.intestatario)}</span></div></div>` : ''}</div>
      </div>` + foot();
  }
  if (p.startsWith('sez:')) {
    const s = p.slice(4);
    const righe = x.righe.map((r, i) => ({ r, i })).filter(o => o.r.sezione === s);
    const card = ({ r, i }, n) => {
      const k = f => `r${i}.${f}`;
      let h = `<div class="scard"><h4>Riga ${n + 1}${spiega(r.codice) ? ' · ' + esc(spiega(r.codice)) : ''}</h4>`;
      if (s === 'INPS') {
        h += campo(k('ente'), 'Codice sede', r.ente) + campo(k('codice'), 'Causale contributo', r.codice) +
          campo(k('matricola'), 'Matricola INPS / codice INPS / filiale azienda', r.matricola) +
          campo(k('rif'), 'Periodo di riferimento da (mm/aaaa)', r.rif) + campo(k('rifA'), 'Periodo di riferimento a (mm/aaaa)', r.rifA);
      } else {
        if (s === 'Regioni') h += campo(k('ente'), 'Codice regione', r.ente);
        if (s === 'IMU/tributi locali') {
          h += campo(k('ente'), 'Codice ente / codice comune', r.ente);
          const f = r.imu || {};
          const flag = [f.ravv && 'Ravvedimento', f.variati && 'Immobili variati', f.acc && 'Acconto', f.saldo && 'Saldo'].filter(Boolean);
          if (flag.length || f.num) h += `<div class="tip">Caselle da spuntare: <b>${flag.join(', ') || '—'}</b>${f.num ? ` · Numero immobili: <b>${esc(f.num)}</b>` : ''}</div>`;
        }
        h += campo(k('codice'), 'Codice tributo', r.codice) + campo(k('rif'), s === 'Erario' ? 'Rateazione / regione / prov. / mese rif.' : 'Rateazione / mese rif.', r.rif) +
          campo(k('anno'), 'Anno di riferimento', r.anno);
      }
      h += imp(k('debito'), 'Importo a debito versato', r.debito) + imp(k('credito'), 'Importo a credito compensato', r.credito);
      return h + `</div>`;
    };
    const tot = righe.reduce((a, { r }) => a + (+r.debito || 0) - (+r.credito || 0), 0);
    return head(SEZ_INFO[s], `${righe.length} ${righe.length === 1 ? 'riga' : 'righe'} da inserire`) + `<div class="sbody">
      <div class="tip">Nell'app vera: apri <b>${SEZ_INFO[s]}</b> e aggiungi una riga per ogni scheda qui sotto.</div>
      ${righe.map(card).join('')}
      <div class="srow"><span>Totale sezione</span><b>${eur2(tot)} €</b></div></div>` + foot();
  }
  if (p === 'riepilogo') {
    const perSez = SEZ.map(s => [s, x.righe.filter(r => r.sezione === s).reduce((a, r) => a + (+r.debito || 0) - (+r.credito || 0), 0)]).filter(([s]) => x.righe.some(r => r.sezione === s));
    return head('Riepilogo', 'Controlla prima di confermare') + `<div class="sbody">
      <div class="scard">${perSez.map(([s, v]) => `<div class="srow"><span>${SEZ_INFO[s]}</span><span>${eur2(v)} €</span></div>`).join('')}
      <div class="srow big"><span>Saldo finale</span><span>${eur2(t.saldo)} €</span></div></div>
      <div class="tip">Il saldo finale nell'app vera deve essere <b>identico</b> a quello del PDF. Se non torna, manca o è sbagliata una riga.</div>
      <div class="scard">${campo('saldo', 'Saldo finale (da confrontare)', eur2(t.saldo) + ' €', importoPerBanca(t.saldo))}
      ${campo('data', 'Data di addebito (entro la scadenza)', dataIt(x.scadenza), dataIt(x.scadenza))}
      <div class="sfield"><div class="l">Conto di addebito</div><div class="v" style="cursor:default"><span class="txt">Il tuo conto corrente</span></div></div></div>
      </div>` + foot('Conferma');
  }
  if (p === 'conferma') {
    return head('Autorizza', 'Ultimo passo') + `<div class="sbody">
      <div class="scard" style="text-align:center"><div style="font-size:13px;color:#6b7280">Stai pagando</div><div style="font-size:28px;font-weight:800;margin:4px 0">${eur2(t.saldo)} €</div><div style="font-size:13px;color:#6b7280">F24 ordinario · addebito il ${dataIt(x.scadenza)}</div></div>
      <div class="tip">Nell'app vera qui ti chiede di <b>autorizzare</b> con notifica, PIN o impronta. Nel simulatore non succede nulla.</div>
      </div>` + foot('Autorizza (simulato)');
  }
  // fatto
  return head('Fatto', '', false) + `<div class="sbody"><div class="okbig"><div class="c">✓</div>
    <div style="font-size:18px;font-weight:700">Simulazione completata</div>
    <p style="color:#5b6270">Nessun pagamento è partito. Ora rifai gli stessi passi nell'app vera della banca, poi scarica la <b>quietanza</b> e mandala al commercialista.</p></div>
    <div class="scard" style="font-size:13px">${x.pagato ? '<b style="color:#1d8a52">Questo F24 è già segnato come pagato.</b>' : 'Quando hai pagato davvero, segnalo qui sotto.'}</div></div>
    <div class="sfoot"><button class="sec" data-nav="restart">Ricomincia</button>${x.pagato ? '' : '<button class="pri" data-pagato>Ho pagato davvero</button>'}</div>`;
}

function renderSim() {
  const sel = $('#simSel');
  const lista = [...f24].sort((a, b) => (a.pagato - b.pagato) || a.scadenza.localeCompare(b.scadenza));
  if (!lista.length) {
    sel.innerHTML = '<option>Nessun F24: importane uno dalla scheda "I miei F24"</option>'; sel.disabled = true;
    $('#screen').innerHTML = `<div class="sbody" style="display:flex;align-items:center;justify-content:center;text-align:center;color:#6b7280;padding:40px">Importa un F24 in PDF per vedere qui la simulazione.</div>`;
    $('#dots').innerHTML = ''; $('#simPdfCard').style.display = 'none'; $('#simInfo').innerHTML = ''; $('#simProgTxt').textContent = ''; $('#simProg').style.width = '0';
    return;
  }
  sel.disabled = false;
  if (!lista.some(f => f.id === sim.id)) { sim.id = lista[0].id; sim.step = 0; }
  sel.innerHTML = lista.map(f => `<option value="${f.id}" ${f.id === sim.id ? 'selected' : ''}>${esc(f.nome)} — ${eur2(totali(f).saldo)} € — ${dataIt(f.scadenza)}${f.pagato ? ' (pagato)' : ''}</option>`).join('');
  const x = simF24(), P = passi(x);
  sim.step = Math.max(0, Math.min(sim.step, P.length - 1));
  $('#screen').innerHTML = `<div class="watermark">SIMULAZIONE</div>` + schermata(x, P[sim.step]);
  $('#dots').innerHTML = P.map((_, i) => `<i class="${i === sim.step ? 'on' : ''}"></i>`).join('');

  const chiavi = chiaviCampi(x), fatti = chiavi.filter(k => x.simFatti?.[k]).length;
  $('#simProg').style.width = (fatti / chiavi.length * 100) + '%';
  $('#simProgTxt').textContent = `Campi riportati nell'app vera: ${fatti} su ${chiavi.length}`;
  $('#simInfo').innerHTML = `<div class="flex" style="margin-top:10px">${statoPill(x)}<span class="muted">Saldo ${eur2(totali(x).saldo)} € · ${x.righe.length} righe</span></div>`;
  const pdfCard = $('#simPdfCard');
  if (x.pdf) {
    pdfCard.style.display = 'block';
    const src = x.pdf.url + '#toolbar=0&view=FitH';
    if ($('#simPdf').dataset.src !== src) { $('#simPdf').src = src; $('#simPdf').dataset.src = src; }
  } else pdfCard.style.display = 'none';
}

function apriSimulatore(id) { sim = { id, step: 0 }; vaiTab('sim'); }

$('#simSel').onchange = e => { sim = { id: e.target.value, step: 0 }; renderSim(); };
$('#screen').addEventListener('click', e => {
  const x = simF24(); if (!x) return;
  const tick = e.target.closest('[data-tick]');
  if (tick) {
    const key = tick.closest('[data-key]').dataset.key;
    x.simFatti = { ...(x.simFatti || {}), [key]: !x.simFatti?.[key] };
    salvaF24(); renderSim(); return;
  }
  const v = e.target.closest('[data-copy]'); if (v) { copia(v.dataset.copy); return; }
  const nav = e.target.closest('[data-nav]');
  if (nav) { sim.step = nav.dataset.nav === 'restart' ? 0 : sim.step + (+nav.dataset.nav); $('#screen').scrollTop = 0; renderSim(); return; }
  if (e.target.closest('[data-pagato]')) { if (confirm('Confermi di aver pagato questo F24 nella vera app della banca?')) { segnaPagato(x.id, true); renderSim(); } }
});
onTab.sim = renderSim;

// riapre l'ultima scheda usata
vaiTab(store.get('tab', 'calc'));
