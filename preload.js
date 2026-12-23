const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  /** Apre la finestra per scegliere un PDF e lo legge. */
  scegliPdf: () => ipcRenderer.invoke('pdf:scegli'),
  /** Legge un PDF trascinato nella finestra. */
  leggiPdfTrascinato: (file) => ipcRenderer.invoke('pdf:leggi', webUtils.getPathForFile(file)),
  /** Rilegge un PDF già importato (per l'anteprima). */
  leggiPdf: (percorso) => ipcRenderer.invoke('pdf:leggi', percorso),
  copia: (testo) => ipcRenderer.invoke('appunti:copia', testo),
  versione: () => ipcRenderer.invoke('app:versione'),
  /** Scarica gli annunci di lavoro dalle fonti pubbliche. */
  cercaOpportunita: () => ipcRenderer.invoke('opp:cerca'),
  /** IA locale (Ollama): elenco modelli e riscrittura di un messaggio. */
  modelliIA: () => ipcRenderer.invoke('llm:modelli'),
  riscriviIA: (dati) => ipcRenderer.invoke('llm:riscrivi', dati),
  /** IA locale: voto e tipo di lavoro di un annuncio. */
  valutaIA: (dati) => ipcRenderer.invoke('llm:valuta', dati),
  preparaIA: (dati) => ipcRenderer.invoke('llm:prepara', dati),
  /** Swipe: contatto dello studio, account collegati, invii automatici. */
  trovaContatto: (annuncio) => ipcRenderer.invoke('contatto:trova', annuncio),
  account: () => ipcRenderer.invoke('account:stato'),
  salvaAccount: (dati) => ipcRenderer.invoke('account:salva', dati),
  provaGmail: () => ipcRenderer.invoke('account:provaGmail'),
  provaMastodon: () => ipcRenderer.invoke('account:provaMastodon'),
  inviaEmail: (dati) => ipcRenderer.invoke('invio:email', dati),
  inviaMastodon: (dati) => ipcRenderer.invoke('invio:mastodon', dati),
  scegliCv: () => ipcRenderer.invoke('cv:scegli'),
  /** Licenze delle app date ai clienti (azioni in src/licenze.js). */
  licenze: (azione, dati) => ipcRenderer.invoke('licenze', azione, dati),
  /** Apre il programma di posta con un link mailto:. */
  apriEmail: (url) => ipcRenderer.invoke('email:apri', url),
});
