const { app, BrowserWindow, ipcMain, dialog, clipboard, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

let parser;
const caricaParser = async () => (parser ??= await import(pathToFileURL(path.join(__dirname, 'src', 'f24-parser.mjs')).href));

function creaFinestra() {
  const win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 900,
    minHeight: 640,
    title: 'Partita IVA facile',
    backgroundColor: '#f6f7f9',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      plugins: true, // visualizzatore PDF integrato per l'anteprima
    },
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  // i link esterni si aprono nel browser, mai dentro l'app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', e => e.preventDefault());
}

async function leggiPdf(percorso) {
  if (!/\.pdf$/i.test(percorso)) return { errore: 'Il file non è un PDF.' };
  const dati = await fs.readFile(percorso);
  const { leggiF24 } = await caricaParser();
  const esito = await leggiF24(dati);
  return { ...esito, percorso, nomeFile: path.basename(percorso), url: pathToFileURL(percorso).href };
}

ipcMain.handle('pdf:scegli', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, {
    title: "Scegli l'F24 in PDF",
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  try { return await leggiPdf(r.filePaths[0]); } catch (err) { return { errore: 'Non riesco a leggere il PDF: ' + err.message }; }
});

ipcMain.handle('pdf:leggi', async (_e, percorso) => {
  try { return await leggiPdf(String(percorso)); } catch (err) { return { errore: 'Non riesco a leggere il PDF: ' + err.message }; }
});

ipcMain.handle('appunti:copia', (_e, testo) => { clipboard.writeText(String(testo)); return true; });

ipcMain.handle('app:versione', () => app.getVersion());

// Annunci di lavoro da fonti pubbliche (vedi src/opportunita.js)
ipcMain.handle('opp:cerca', async () => {
  try { return await require('./src/opportunita.js').cercaOpportunita(); }
  catch (err) { return { errore: err.message }; }
});

// IA locale (Ollama) per riscrivere i messaggi
ipcMain.handle('llm:modelli', async () => {
  try { return await require('./src/ollama.js').modelli(); } catch (err) { return { errore: err.message }; }
});
ipcMain.handle('llm:valuta', async (_e, dati) => {
  try { return await require('./src/ollama.js').valuta(dati); } catch (err) { return { errore: err.message }; }
});
ipcMain.handle('llm:riscrivi', async (_e, dati) => {
  try { return await require('./src/ollama.js').riscrivi(dati); } catch (err) { return { errore: err.message }; }
});

ipcMain.handle('llm:prepara', async (_e, dati) => {
  try { return await require('./src/ollama.js').prepara(dati); } catch (err) { return { errore: err.message }; }
});

// Swipe: trova a chi scrivere e invia (vedi src/contatti.js e src/invio.js)
const prova = f => async (_e, ...a) => { try { return await f(...a); } catch (err) { return { errore: err.message }; } };
ipcMain.handle('contatto:trova', prova(a => require('./src/contatti.js').trovaContatto(a)));
ipcMain.handle('account:stato', prova(() => require('./src/invio.js').stato()));
ipcMain.handle('account:salva', prova(d => require('./src/invio.js').salva(d)));
ipcMain.handle('account:provaGmail', prova(() => require('./src/invio.js').provaGmail()));
ipcMain.handle('account:provaMastodon', prova(() => require('./src/invio.js').provaMastodon()));
ipcMain.handle('invio:email', prova(d => require('./src/invio.js').inviaEmail(d)));
ipcMain.handle('invio:mastodon', prova(d => require('./src/invio.js').inviaMastodon(d)));
ipcMain.handle('cv:scegli', async () => {
  const r = await dialog.showOpenDialog({ title: 'Scegli il CV da allegare', filters: [{ name: 'PDF', extensions: ['pdf'] }], properties: ['openFile'] });
  return r.canceled ? null : r.filePaths[0];
});

// Licenze delle app date ai clienti (vedi src/licenze.js)
const AZIONI_LICENZE = ['dati', 'aggiungiApp', 'eliminaApp', 'pubblica', 'ritira', 'salva', 'stato', 'elimina', 'togliPc', 'verifica'];
ipcMain.handle('licenze', prova((azione, dati) => {
  if (!AZIONI_LICENZE.includes(azione)) throw new Error('Azione non prevista');
  return require('./src/licenze.js').apri(path.join(app.getPath('userData'), 'licenze.json'))[azione](dati || {});
}));

// Apre il programma di posta con il messaggio già compilato (solo link mailto:)
ipcMain.handle('email:apri', (_e, url) => {
  if (!/^mailto:/i.test(String(url))) return false;
  shell.openExternal(String(url)); return true;
});

/* ---------- aggiornamento automatico (solo nell'app installata) ----------
   A ogni push su GitHub viene pubblicata una nuova versione: l'app la scarica
   in background e propone di riavviarsi per installarla. */
function avviaAggiornamenti() {
  // le portable non passano da qui: una si aggiorna con auto-update.js, quella "fissa" mai
  if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  let chiesto = false;
  autoUpdater.on('update-downloaded', async (info) => {
    if (chiesto) return;
    chiesto = true;
    const win = BrowserWindow.getAllWindows()[0];
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Riavvia ora', 'Più tardi'],
      defaultId: 0,
      cancelId: 1,
      title: 'Aggiornamento pronto',
      message: `È pronta la versione ${info.version} di Partita IVA facile.`,
      detail: 'Riavvia per usarla subito, oppure verrà installata alla prossima chiusura.',
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });
  autoUpdater.on('error', (err) => console.error('Aggiornamento non riuscito:', err?.message));
  const controlla = () => autoUpdater.checkForUpdates().catch(() => {});
  controlla();
  setInterval(controlla, 30 * 60 * 1000); // ricontrolla ogni 30 minuti
}

// Controllo rapido dell'app impacchettata: "Partita IVA facile.exe" --leggi-pdf file.pdf
const iPdf = process.argv.indexOf('--leggi-pdf');
if (iPdf > 0) {
  app.whenReady().then(async () => {
    const esito = await leggiPdf(process.argv[iPdf + 1]).catch(err => ({ errore: err.message }));
    const righe = esito.modelli?.[0]?.righe?.length ?? 0;
    require('node:fs').writeFileSync(process.argv[iPdf + 2] || 'leggi-pdf.txt',
      esito.errore ? 'ERRORE ' + esito.errore : `OK ${righe} righe, saldo ${esito.modelli[0].saldoCalcolato}`);
    app.exit(0);
  });
} else app.whenReady().then(() => {
  creaFinestra();
  avviaAggiornamenti();
  require('./auto-update').avvia();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) creaFinestra(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
