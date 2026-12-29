// La IA corre en una ventana escondida (otro proceso): si truena, la app sigue viva
const { BrowserWindow, ipcMain } = require("electron");

let job = null; // { win, input, report, resolve }

function finish(result) {
  if (!job) return;
  const { win, resolve } = job;
  job = null;
  resolve(result);
  if (!win.isDestroyed()) win.destroy();
}
const mine = (e) => job && e.sender === job.win.webContents;

function setup({ load, preload }) {
  ipcMain.handle("ai-run", (event, input) => new Promise(resolve => {
    finish({ cancelled: true }); // solo un análisis a la vez
    const win = new BrowserWindow({
      show: false, skipTaskbar: true,
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
    });
    win.webContents.isAiWorker = true; // no recargarla si se cae
    const caller = event.sender;
    let stage = "al abrir la IA";
    job = {
      win, input, resolve,
      report: (text) => { stage = text; if (!caller.isDestroyed()) caller.send("ai-status", text); },
    };
    win.webContents.on("render-process-gone", (_, d) => finish({ error: `se cerró (${d.reason}) en: ${stage}` }));
    win.on("closed", () => { if (job?.win === win) finish({ cancelled: true }); });
    load(win);
  }));
  ipcMain.on("ai-cancel", () => finish({ cancelled: true }));
  ipcMain.handle("ai-job", (e) => (mine(e) ? job.input : null));
  ipcMain.on("ai-progress", (e, text) => { if (mine(e)) job.report(text); });
  ipcMain.on("ai-done", (e, result) => { if (mine(e)) finish(result); });
}

module.exports = { setup, stop: () => finish({ cancelled: true }) };
