// Legge un F24 in PDF (modello ufficiale "Mod. F24") e ne estrae i campi.
// Il modello ha una geometria fissa (A4, 595x842 punti): le colonne si
// riconoscono dalla posizione orizzontale, le sezioni dalle intestazioni.

import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
let pdfjsPromise;
const pdfjs = () => (pdfjsPromise ??= import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href));

const W = 595.22; // larghezza di riferimento del modello

/** Estrae il testo con le coordinate (y dall'alto) da ogni pagina. */
export async function estraiTesto(data) {
  const { getDocument } = await pdfjs();
  const doc = await getDocument({ data: new Uint8Array(data), verbosity: 0, isEvalSupported: false }).promise;
  const pagine = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const k = W / vp.width; // normalizza alla larghezza di riferimento
    pagine.push(tc.items
      .filter(i => i.str && i.str.trim())
      .map(i => ({ s: i.str, x: i.transform[4] * k, y: (vp.height - i.transform[5]) * k, w: i.width * k })));
  }
  await doc.destroy();
  return pagine;
}

// ---------- utilità ----------
const unisci = arr => arr.sort((a, b) => a.x - b.x).map(i => i.s).join('').replace(/\s+/g, '');
const tra = (arr, x0, x1) => arr.filter(i => i.x >= x0 && i.x < x1);

function importo(items, xVirgola) {
  // la parte intera sta a sinistra della virgola stampata, i centesimi a destra
  const euro = unisci(tra(items, xVirgola - 64, xVirgola - 0.5).filter(i => i.s.trim() !== ','));
  const cent = unisci(tra(items, xVirgola - 0.5, xVirgola + 19).filter(i => i.s.trim() !== ','));
  const tutto = (euro + (cent ? ',' + cent : '')).replace(/,,/g, ',');
  if (!/\d/.test(tutto)) return 0;
  const n = parseFloat(tutto.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function righe(items, tolleranza = 3.5) {
  const ordinati = [...items].sort((a, b) => a.y - b.y);
  const gruppi = [];
  for (const it of ordinati) {
    const g = gruppi.find(g => Math.abs(g.y - it.y) <= tolleranza);
    if (g) g.items.push(it); else gruppi.push({ y: it.y, items: [it] });
  }
  return gruppi;
}

// Colonne (in punti, sulla larghezza di riferimento)
const COL = {
  tributo: [150, 214], rateaz: [214, 278], anno: [278, 322],
  virgolaDeb: 385.5, virgolaCred: 472.5,
  inps: { sede: [18, 52], causale: [52, 106], matricola: [106, 212], da: [212, 266], a: [266, 322] },
  regione: [18, 70],
  imu: { ente: [18, 70], ravv: [70, 85], variati: [85, 100], acc: [100, 112], saldo: [112, 128], num: [128, 160] },
};

const SEZIONI = [
  { id: 'Erario', re: /^SEZIONE ERARIO/i },
  { id: 'INPS', re: /^SEZIONE INPS/i },
  { id: 'Regioni', re: /^SEZIONE REGIONI/i },
  { id: 'IMU/tributi locali', re: /^SEZIONE IMU/i },
  { id: 'Altri enti', re: /^SEZIONE ALTRI ENTI/i },
];

export function leggiPagina(items) {
  const testo = items.map(i => i.s).join(' ');
  if (!/SEZIONE ERARIO/i.test(testo)) return null;

  // --- intestazioni di sezione e righe TOTALE
  const intest = [];
  for (const it of items) for (const s of SEZIONI) if (s.re.test(it.s.trim())) intest.push({ ...s, y: it.y });
  intest.sort((a, b) => a.y - b.y);
  const totali = items.filter(i => i.s.trim() === 'TOTALE').map(i => i.y).sort((a, b) => a - b);

  const out = { righe: [], avvisi: [] };

  for (const sez of intest) {
    if (sez.id === 'Altri enti') continue; // INAIL/casse: rare per una P.IVA, segnalate a parte
    const fine = totali.find(y => y > sez.y + 5) ?? sez.y + 100;
    const zona = items.filter(i => i.y > sez.y + 4 && i.y < fine - 4);
    for (const g of righe(zona)) {
      const it = g.items;
      const r = { sezione: sez.id };
      r.debito = importo(it, COL.virgolaDeb);
      r.credito = importo(it, COL.virgolaCred);
      if (sez.id === 'INPS') {
        r.ente = unisci(tra(it, ...COL.inps.sede));
        r.codice = unisci(tra(it, ...COL.inps.causale)).toUpperCase();
        r.matricola = unisci(tra(it, ...COL.inps.matricola));
        r.rif = unisci(tra(it, ...COL.inps.da));
        r.rifA = unisci(tra(it, ...COL.inps.a));
        if (!/^[A-Z0-9]{1,4}$/.test(r.codice) || /[a-z]{3}/.test(r.matricola)) continue;
      } else {
        r.codice = unisci(tra(it, ...COL.tributo)).toUpperCase();
        r.rif = unisci(tra(it, ...COL.rateaz));
        r.anno = unisci(tra(it, ...COL.anno));
        if (sez.id === 'Regioni') r.ente = unisci(tra(it, ...COL.regione));
        if (sez.id === 'IMU/tributi locali') {
          r.ente = unisci(tra(it, ...COL.imu.ente)).toUpperCase();
          const x = k => /x/i.test(unisci(tra(it, ...COL.imu[k])));
          r.imu = { ravv: x('ravv'), variati: x('variati'), acc: x('acc'), saldo: x('saldo'), num: unisci(tra(it, ...COL.imu.num)) };
        }
        if (!/^[0-9A-Z]{4}$/.test(r.codice)) continue;
        if (r.anno && !/^(19|20)\d\d$/.test(r.anno)) continue;
      }
      if (!r.debito && !r.credito) continue;
      out.righe.push(r);
    }
  }

  // --- contribuente
  const etichetta = (re) => items.filter(i => re.test(i.s.trim())).sort((a, b) => a.y - b.y)[0];
  const cfLab = etichetta(/^CODICE FISCALE$/i);
  if (cfLab) {
    const cf = unisci(items.filter(i => Math.abs(i.y - cfLab.y) < 3 && i.x > 110 && i.x < 360)).toUpperCase();
    if (/^[A-Z0-9]{11,16}$/.test(cf)) out.codiceFiscale = cf;
  }
  const anagLab = etichetta(/^DATI ANAGRAFICI$/i);
  if (anagLab) {
    const riga = items.filter(i => Math.abs(i.y - anagLab.y) < 3 && i.x > 110);
    out.cognome = riga.filter(i => i.x < 405).sort((a, b) => a.x - b.x).map(i => i.s).join(' ').trim();
    out.nome = riga.filter(i => i.x >= 405).sort((a, b) => a.x - b.x).map(i => i.s).join(' ').trim();
  }

  // --- saldo finale stampato
  const sfLab = etichetta(/^SALDO FINALE$/i);
  if (sfLab) {
    const zona = items.filter(i => i.y > sfLab.y + 2 && i.y < sfLab.y + 20 && i.x > 500);
    const nums = zona.filter(i => /\d/.test(i.s)).sort((a, b) => a.x - b.x).map(i => i.s.replace(/\s/g, ''));
    if (nums.length) {
      const s = nums.length >= 2 && !nums[0].includes(',') ? nums.slice(0, -1).join('') + ',' + nums.at(-1) : nums.join('');
      const n = parseFloat(s.replace(/\./g, '').replace(',', '.'));
      if (Number.isFinite(n)) out.saldoStampato = n;
    }
  }

  // --- note (es. "Scadenza versamento: 30/11/2026 Versare utilizzando: ...")
  const scad = testo.match(/scadenza[^0-9]{0,30}(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/i);
  if (scad) out.scadenza = `${scad[3]}-${scad[2].padStart(2, '0')}-${scad[1].padStart(2, '0')}`;
  const canale = testo.match(/Versare utilizzando:\s*([^)]+)/i);
  if (canale) out.canale = canale[1].trim();

  if (intest.some(s => s.id === 'Altri enti')) {
    const z = items.filter(i => i.y > intest.find(s => s.id === 'Altri enti').y && /\d+,?\d*/.test(i.s) && i.x > 320 && i.x < 500);
    if (z.length) out.avvisi.push('La sezione "Altri enti previdenziali" sembra compilata: non la leggo in automatico, ricopiala a mano.');
  }
  return out;
}

/** Analizza i dati di un PDF e restituisce uno o più modelli F24. */
export async function leggiF24(data) {
  const pagine = await estraiTesto(data);
  if (!pagine.some(p => p.length > 20)) {
    return { errore: 'Il PDF non contiene testo (probabilmente è una scansione). Inserisci i dati a mano.' };
  }
  const modelli = [];
  for (const items of pagine) {
    const m = leggiPagina(items);
    if (!m) continue;
    const chiave = JSON.stringify(m.righe);
    if (modelli.some(x => JSON.stringify(x.righe) === chiave)) continue; // copia per banca / per il contribuente
    m.saldoCalcolato = Math.round(m.righe.reduce((s, r) => s + r.debito - r.credito, 0) * 100) / 100;
    if (m.saldoStampato != null && Math.abs(m.saldoStampato - m.saldoCalcolato) > 0.009) {
      m.avvisi.push(`Il saldo letto (${m.saldoCalcolato.toFixed(2)}) non coincide con il saldo finale stampato (${m.saldoStampato.toFixed(2)}): controlla le righe.`);
    }
    modelli.push(m);
  }
  if (!modelli.length) return { errore: 'Non riconosco un modello F24 ordinario in questo PDF.' };
  return { modelli };
}
