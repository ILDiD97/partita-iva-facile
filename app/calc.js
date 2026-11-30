/* Calcolo tasse: forfettario vs ordinario (parametri 2026) */
/* ---------- parametri 2026 ---------- */
const P = {
  limiteForf: 85000, uscitaImmediata: 100000,
  irpef: [[28000,.23],[50000,.33],[Infinity,.43]],
  gs: {aliq:.2607, massimale:122295},
  minimale: 18808,
  art: {aliq:.24, fisso:18808*.24+7.44},
  com: {aliq:.2448, fisso:18808*.2448+7.44},
};

function contributi(reddito, cassa, forf){
  if(cassa==='gs') return Math.min(reddito,P.gs.massimale)*P.gs.aliq;
  if(cassa==='custom') return Math.max(num('#cMin'), reddito*num('#cPerc')/100);
  const c = P[cassa];
  let tot = c.fisso + Math.max(0, reddito-P.minimale)*c.aliq;
  if(forf && $('#riduz').checked) tot *= .65;
  return tot;
}
function irpefLorda(imp){
  let tot=0, prev=0;
  for(const [lim,a] of P.irpef){ if(imp>prev) tot += (Math.min(imp,lim)-prev)*a; prev=lim; }
  return tot;
}
function detrazAutonomo(r){ // art. 13 c.5 e 5-bis TUIR
  let d = 0;
  if(r<=5500) d=1265;
  else if(r<=28000) d=500+765*(28000-r)/22500;
  else if(r<=50000) d=500*(50000-r)/22000;
  if(r>11000 && r<=17000) d+=50;
  return d;
}

function calcForf(ricavi, costi, cassa){
  const coeff = num('#coeff')/100;
  const reddito = ricavi*coeff;
  const contr = contributi(reddito, cassa, true);
  const imponibile = Math.max(0, reddito-contr);
  const aliq = $('#startup').checked ? .05 : .15;
  const imposta = imponibile*aliq;
  return {reddito, contr, imponibile, aliq, imposta, tasse:imposta, netto: ricavi-costi-contr-imposta};
}
function calcOrd(ricavi, costi, cassa){
  const extra = num('#extraOrd');
  const reddito = Math.max(0, ricavi-costi-extra);
  const contr = contributi(reddito, cassa, false);
  const imponibile = Math.max(0, reddito-contr-num('#oneri'));
  const lorda = irpefLorda(imponibile);
  const detr = Math.min(lorda, detrazAutonomo(reddito));
  const irpef = lorda-detr;
  const addR = imponibile*num('#addReg')/100, addC = imponibile*num('#addCom')/100;
  const tasse = irpef+addR+addC;
  return {reddito, contr, imponibile, lorda, detr, irpef, addR, addC, tasse, extra, netto: ricavi-costi-extra-contr-tasse};
}

function renderCalc(){
  const ricavi=num('#ricavi'), costi=num('#costi'), cassa=$('#cassa').value;
  $('#customBox').style.display = cassa==='custom'?'block':'none';
  $('#riduzBox').style.display = (cassa==='art'||cassa==='com')?'flex':'none';
  const F=calcForf(ricavi,costi,cassa), O=calcOrd(ricavi,costi,cassa);
  const forfOk = ricavi<=P.limiteForf;

  // avvisi
  let av='';
  if(ricavi>P.uscitaImmediata) av+=`<div class="note bad">Sopra ${eur(P.uscitaImmediata)} si esce dal forfettario <b>subito</b>, già nell'anno in corso (dall'IVA della fattura che supera la soglia).</div>`;
  else if(!forfOk) av+=`<div class="note warn">Sopra ${eur(P.limiteForf)} di incassi il forfettario non è più possibile dall'anno successivo.</div>`;
  if(costi>ricavi) av+=`<div class="note warn">Le spese superano gli incassi: controlla i numeri.</div>`;
  $('#avvisi').innerHTML=av;

  const win = forfOk && F.netto>=O.netto ? 'F' : 'O';
  const box=(k,nome,col,R)=>{
    const carico=R.contr+R.tasse, base=Math.max(ricavi,1);
    const w = v=>Math.max(0,v/base*100).toFixed(2)+'%';
    const spese = ricavi-R.netto-carico;
    return `<div class="reg ${win===k?'win':''}">
      <div class="name"><span style="color:${col}">${nome}</span>${win===k?'<span class="badge">Conviene</span>':''}</div>
      <div class="muted" style="font-size:13px">Ti restano in tasca</div>
      <div class="big">${eur(R.netto)}</div>
      <div class="muted" style="font-size:13px">Tasse + contributi: <b style="color:var(--ink)">${eur(carico)}</b> (${pct(carico/base)} degli incassi)</div>
      <div class="bar"><span style="width:${w(R.netto)};background:var(--good)"></span><span style="width:${w(R.contr)};background:var(--warn)"></span><span style="width:${w(R.tasse)};background:var(--bad)"></span><span style="width:${w(spese)};background:var(--muted)"></span></div>
      ${k==='F'&&!forfOk?'<div class="note bad" style="margin:6px 0 0">Non applicabile con questi incassi</div>':''}
    </div>`;
  };
  $('#vs').innerHTML = box('F','Forfettario','var(--forf)',F)+box('O','Ordinario','var(--ord)',O)
    + `<div class="legend" style="grid-column:1/-1"><span><i style="background:var(--good)"></i>Netto</span><span><i style="background:var(--warn)"></i>Contributi</span><span><i style="background:var(--bad)"></i>Imposte</span><span><i style="background:var(--muted)"></i>Spese</span></div>`;

  // pareggio: costi a cui l'ordinario eguaglia il forfettario
  let ver='';
  if(forfOk){
    const diff=F.netto-O.netto;
    const diffAt = c => calcForf(ricavi,c,cassa).netto - calcOrd(ricavi,c,cassa).netto;
    let lo=0, hi=ricavi, be=null;
    if(diffAt(lo)>0 && diffAt(hi)<0){ for(let i=0;i<50;i++){ const m=(lo+hi)/2; diffAt(m)>0?lo=m:hi=m; } be=lo; }
    ver = diff>=0
      ? `<div class="note good">Con questi numeri il <b>forfettario</b> ti fa risparmiare circa <b>${eur(diff)}</b> all'anno.</div>`
      : `<div class="note good">Con questi numeri l'<b>ordinario</b> ti fa risparmiare circa <b>${eur(-diff)}</b> all'anno.</div>`;
    if(be!==null) ver+=`<p class="muted" style="margin:0">L'ordinario diventa conveniente solo se le spese reali superano circa <b style="color:var(--ink)">${eur(be)}</b> (${pct(be/Math.max(ricavi,1))} degli incassi).</p>`;
    else if(diff>=0) ver+=`<p class="muted" style="margin:0">Con questi incassi il forfettario resta più conveniente qualunque sia il livello delle spese.</p>`;
  }
  ver+=`<p class="hint">In ordinario c'è anche l'IVA: la incassi dai clienti e la versi allo Stato, quindi non cambia il tuo netto, ma se i clienti sono privati ti rende più caro. Nel forfettario non la applichi.</p>`;
  $('#verdetto').innerHTML=ver;

  // dettaglio
  const r=(l,a,b,cls='')=>`<tr class="${cls}"><td>${l}</td><td class="n">${a}</td><td class="n">${b}</td></tr>`;
  $('#dett').innerHTML = `<tr><th></th><th class="n" style="color:var(--forf)">Forfettario</th><th class="n" style="color:var(--ord)">Ordinario</th></tr>`
   + r('Incassi',eur(ricavi),eur(ricavi))
   + r('Come si calcola il reddito',`incassi × ${$('#coeff').value}%`,`incassi − spese${O.extra?' − costo extra':''}`)
   + r('Reddito',eur(F.reddito),eur(O.reddito))
   + r('Contributi previdenziali',eur(F.contr),eur(O.contr))
   + r('Reddito su cui si pagano le imposte',eur(F.imponibile),eur(O.imponibile))
   + r('Imposta',`${eur(F.imposta)} <span class="muted">(${pct(F.aliq)} fissa)</span>`,`IRPEF ${eur(O.lorda)}`)
   + r('Detrazione lavoro autonomo','—',`−${eur(O.detr)}`)
   + r('Addizionali regionale + comunale','—',eur(O.addR+O.addC))
   + r('Totale imposte',eur(F.tasse),eur(O.tasse),'tot')
   + r('Netto in tasca (dopo le spese)',eur(F.netto),eur(O.netto),'tot');

  // accantonamento
  const R = win==='F'?F:O, nome = win==='F'?'forfettario':'ordinario';
  const quota = (R.contr+R.tasse)/Math.max(ricavi,1);
  $('#accant').innerHTML = `<p style="margin:0 0 6px">Nel regime ${nome}, per ogni fattura incassata metti da parte circa il <b style="font-size:20px">${pct(quota)}</b>.</p>
   <p class="muted" style="margin:0">Su una fattura da 1.000 € sono circa <b style="color:var(--ink)">${eur(1000*quota)}</b>. In un anno: ${eur(R.contr+R.tasse)} (${eur((R.contr+R.tasse)/12)} al mese). Tienili su un conto o salvadanaio separato.</p>`;

  store.set('calc', Object.fromEntries(CALC_IDS.map(id=>[id, $('#'+id).type==='checkbox'?$('#'+id).checked:$('#'+id).value])));
}
const CALC_IDS=['ricavi','costi','coeff','startup','cassa','cPerc','cMin','riduz','addReg','addCom','extraOrd','oneri'];
{ const s=store.get('calc',null); if(s) CALC_IDS.forEach(id=>{ if(s[id]===undefined) return; const el=$('#'+id); el.type==='checkbox'?el.checked=s[id]:el.value=s[id]; }); }
CALC_IDS.forEach(id=>$('#'+id).addEventListener('input',renderCalc));
renderCalc();

