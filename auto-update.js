// Aggiornamento automatico dell'exe portable. File gestito dalla skill /pubblica-exe.
// All'avvio lancia update-exe.ps1 (incluso nell'exe), che scarica la nuova versione.
// Da dove la prende lo dice aggiornamento.ini (anche lui incluso): GitHub, Dropbox, server o rete.
// L'exe "fisso" ha "esemplare": "fisso" nel suo package.json e non controlla mai niente.
// Uso, in main.js:  app.whenReady().then(() => require('./auto-update').avvia());
const { app } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function avvia() {
  const exe = process.env.PORTABLE_EXECUTABLE_FILE;
  const pkg = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8'));
  if (!app.isPackaged || !exe || pkg.esemplare !== 'portable') return;
  try {
    // Copia fuori dalla cartella temporanea della portable, che sparisce alla chiusura
    const script = path.join(os.tmpdir(), `update-exe-${process.pid}.ps1`);
    fs.copyFileSync(path.join(process.resourcesPath, 'update-exe.ps1'), script);
    const ini = path.join(process.resourcesPath, 'aggiornamento.ini');
    if (fs.existsSync(ini)) fs.copyFileSync(ini, script.replace(/ps1$/, 'ini'));
    // Senza "detached": con quello powershell.exe non parte. Lo script si stacca da solo (-Stacca)
    spawn('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script,
      '-Exe', exe, '-Versione', app.getVersion(), '-Repo', pkg.updateRepo, '-Stacca',
    ], { stdio: 'ignore', windowsHide: true, cwd: path.dirname(exe) })
      .on('error', (err) => console.error('[auto-update]', err.message))
      .unref();
  } catch (err) {
    console.error('[auto-update]', err.message);
  }
}

module.exports = { avvia };
