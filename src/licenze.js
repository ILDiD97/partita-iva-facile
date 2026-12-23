// Licenze delle app che dai ai clienti: chi può ricevere gli aggiornamenti, su quanti PC e quale versione.
// Per ora l'archivio è un file su questo computer. verifica() è la risposta che riceverà l'app del cliente.
const fs = require('node:fs');
const crypto = require('node:crypto');

const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // senza I, L, O, U: si confondono leggendo la chiave
const nuovaChiave = () => Array.from({ length: 20 }, () => ALFABETO[crypto.randomInt(32)]).join('').replace(/(.{5})(?=.)/g, '$1-');
const pulisci = c => String(c || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
const slug = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const confronta = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
const oggi = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const esci = m => { throw new Error(m); };

function apri(file) {
  const vuoto = () => ({ app: [], licenze: [], versioni: [] });
  function dati() {
    if (!fs.existsSync(file)) return vuoto();
    try { return { ...vuoto(), ...JSON.parse(fs.readFileSync(file, 'utf8')) }; }
    catch (_) { return esci(`L'archivio delle licenze è rovinato: ${file}. La copia precedente è nello stesso posto, con ".bak" in fondo.`); }
  }
  function scrivi(d) {
    fs.writeFileSync(file + '.tmp', JSON.stringify(d, null, 1));
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
    fs.renameSync(file + '.tmp', file); // così un blocco a metà scrittura non rovina l'archivio
    return d;
  }
  const trova = (d, id) => d.licenze.find(l => l.id === id) || esci('Licenza non trovata.');

  return {
    dati,

    aggiungiApp({ nome }) {
      const d = dati(), id = slug(nome);
      if (!id) esci("Scrivi il nome dell'app.");
      if (d.app.some(a => a.id === id)) esci("Questa app c'è già.");
      d.app.push({ id, nome: String(nome).trim() });
      return scrivi(d);
    },
    eliminaApp({ id }) {
      const d = dati();
      if (d.licenze.some(l => l.app === id)) esci('Ci sono licenze per questa app: elimina prima quelle.');
      d.app = d.app.filter(a => a.id !== id);
      d.versioni = d.versioni.filter(v => v.app !== id);
      return scrivi(d);
    },

    /** per: 'prova' = solo le licenze di prova, 'tutti' = tutte. Ripetere la stessa versione ne cambia i destinatari. */
    pubblica({ app, versione, per }) {
      const d = dati();
      if (!d.app.some(a => a.id === app)) esci("Scegli l'app.");
      if (!/^\d+\.\d+\.\d+$/.test(versione || '')) esci('La versione va scritta così: 1.2.3');
      const v = d.versioni.find(x => x.app === app && x.versione === versione);
      if (v) v.per = per === 'prova' ? 'prova' : 'tutti';
      else d.versioni.push({ app, versione, per: per === 'prova' ? 'prova' : 'tutti', data: oggi() });
      return scrivi(d);
    },
    ritira({ app, versione }) {
      const d = dati();
      d.versioni = d.versioni.filter(v => !(v.app === app && v.versione === versione));
      return scrivi(d);
    },

    /** Senza id crea la licenza e la sua chiave; con id cambia i dati, mai la chiave. */
    salva({ id, cliente, clienteId, app, scadenza, maxPc, canale }) {
      const d = dati();
      if (!String(cliente || '').trim()) esci('Scrivi il cliente.');
      if (!d.app.some(a => a.id === app)) esci("Scegli l'app.");
      if (scadenza && !/^\d{4}-\d\d-\d\d$/.test(scadenza)) esci('Scadenza non valida.');
      const campi = {
        cliente: String(cliente).trim(), clienteId: clienteId || '', app, scadenza: scadenza || '',
        maxPc: Math.min(999, Math.max(1, Math.floor(+maxPc) || 1)), canale: canale === 'prova' ? 'prova' : 'tutti',
      };
      if (id) Object.assign(trova(d, id), campi);
      else d.licenze.push({ id: crypto.randomUUID(), chiave: nuovaChiave(), stato: 'attiva', creata: oggi(), pc: [], ...campi });
      return scrivi(d);
    },
    stato({ id, stato }) {
      const d = dati();
      trova(d, id).stato = stato === 'sospesa' ? 'sospesa' : 'attiva';
      return scrivi(d);
    },
    elimina({ id }) {
      const d = dati(); trova(d, id);
      d.licenze = d.licenze.filter(l => l.id !== id);
      return scrivi(d);
    },
    togliPc({ id, pc }) {
      const d = dati(), l = trova(d, id);
      l.pc = l.pc.filter(p => p.id !== pc);
      return scrivi(d);
    },

    /** Risposta per l'app del cliente. Senza "pc" è solo una prova dal pannello e non registra niente. */
    verifica({ chiave, app, pc, nomePc, versione }) {
      const d = dati(), k = pulisci(chiave);
      const l = k && d.licenze.find(x => pulisci(x.chiave) === k);
      const no = motivo => ({ ok: false, motivo });
      if (!l || (app && l.app !== app)) return no('Chiave non valida.');
      if (l.stato !== 'attiva') return no('Licenza sospesa.');
      if (l.scadenza && l.scadenza < oggi()) return no('Licenza scaduta.');
      if (pc) {
        let p = l.pc.find(x => x.id === pc);
        if (!p) {
          if (l.pc.length >= l.maxPc) return no(`Licenza già usata su ${l.maxPc} PC.`);
          l.pc.push(p = { id: String(pc), primo: oggi() });
        }
        Object.assign(p, { nome: String(nomePc || 'PC').slice(0, 60), versione: String(versione || '').slice(0, 20), ultimo: new Date().toISOString() });
        scrivi(d);
      }
      const ultima = d.versioni.filter(v => v.app === l.app && (v.per === 'tutti' || l.canale === 'prova'))
        .sort((a, b) => confronta(b.versione, a.versione))[0];
      return { ok: true, cliente: l.cliente, app: l.app, versione: ultima?.versione || null };
    },
  };
}

module.exports = { apri };
