// Prova automatica dell'app: importa un PDF, apre il simulatore e salva
// gli screenshot di ogni schermata. Usa una cartella dati separata.
// Uso: npx electron tools/selftest.js <f24.pdf> <cartella-output>
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const [pdf, out] = process.argv.slice(-2);
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', path.join(out, 'userdata'));
require('../main.js');

const wait = ms => new Promise(r => setTimeout(r, ms));
app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = s => win.webContents.executeJavaScript(s);
    const shot = async name => { await wait(700); fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
    try {
      await shot('01-calcolo');
      await js(`(async()=>{ gestisciEsito(await window.api.leggiPdf(${JSON.stringify(pdf)})); })()`);
      await wait(1500); await shot('02-controllo-pdf');
      await js(`$('#saveF24').click(); document.querySelector('#lista details').open = true;`);
      await shot('03-elenco');
      await js(`apriSimulatore(f24[0].id)`);
      const n = await js(`passi(simF24()).length`);
      for (let i = 0; i < n; i++) {
        if (i === 3) await js(`document.querySelector('#screen [data-tick]')?.click()`);
        await shot(`04-sim-${i}`);
        await js(`sim.step++; renderSim();`);
      }
      const errori = await js(`window.__errori || []`);
      console.log('SELFTEST OK', n, 'schermate', errori);
    } catch (err) { console.error('SELFTEST ERRORE', err); }
    app.quit();
  });
  win.webContents.on('console-message', (_e, _l, msg) => console.log('[pagina]', msg));
});
