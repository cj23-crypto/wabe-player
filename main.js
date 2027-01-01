const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const { readMetadata } = require("./metadata");
const wallpaper = require("./wallpaper");
const taskbar = require("./taskbar");
const whisper = require("./whisper");
const { findCover } = require("./cover");

// Sin esto, Windows puede dejar de pintar ventanas que cree tapadas (el fondo)
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
// Intento contra las ventanas en blanco después de usar el modo escritorio
app.commandLine.appendSwitch("disable-direct-composition");
// Si el proceso de una ventana muere, se vuelve a cargar
app.on("web-contents-created", (_, contents) =>
  contents.on("render-process-gone", () => setTimeout(() => { if (!contents.isDestroyed()) contents.reload(); }, 500)));

const AUDIO_EXTS = [".mp3",".mp4",".wav",".flac",".ogg",".aac",".m4a",".webm",".mkv",".avi",".opus"];

// Incluye subcarpetas (ignora ocultas y enlaces simbólicos, así no hay ciclos)
function getFilesFromFolder(folder, depth = 0) {
  let entries;
  try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return []; }
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const out = [];
  for (const e of entries) {
    const full = path.join(folder, e.name);
    if (e.isDirectory()) {
      if (depth < 8 && !e.name.startsWith(".")) out.push(...getFilesFromFolder(full, depth + 1));
    } else if (e.isFile() && AUDIO_EXTS.includes(path.extname(e.name).toLowerCase())) out.push(full);
  }
  return out;
}

let mainWin = null;
const command = (type, value) => mainWin?.webContents.send("player-command", { type, value });
let playing = false, hasPlayed = false, quitting = false;
const miniOptions = {
  load: (w) => loadPage(w, "mini"),
  preload: path.join(__dirname, "preload.js"),
  onVisible: (v) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("mini-visible", v); },
  onShown: (w) => taskbar.setButtons(w, playing, command),
};
// Solo hay una ventana a la vez: la app o la pestaña flotante
function toMini() {
  if (quitting || !mainWin) return;
  mainWin.hide();
  taskbar.showMini({ ...miniOptions, onRestore: openApp });
}
let ignoreMinimizeUntil = 0;
function openApp() {
  if (!mainWin) return;
  const fromMini = taskbar.isMiniVisible();
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
  taskbar.hideMini();
  mainWin.webContents.invalidate?.();
  if (fromMini) mainWin.webContents.send("app-enter");
}
// En desarrollo se usa el servidor de Vite; instalado, los archivos compilados
const loadPage = (win, hash = "") => app.isPackaged
  ? win.loadFile(path.join(process.resourcesPath, "dist", "index.html"), { hash })
  : win.loadURL("http://localhost:5173/#" + hash);

function createWindow() {
  const win = new BrowserWindow({
    width: 1100, height: 720, minWidth: 360, minHeight: 600,
    backgroundColor: "#0a0a0f",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false, // sigue sincronizando el fondo al minimizar
      // Solo en desarrollo: la página viene de localhost y necesita abrir archivos locales
      webSecurity: app.isPackaged,
      preload: path.join(__dirname, "preload.js"),
    },
    title: "Wave Player",
    show: false,
  });
  win.setMenuBarVisibility(false);
  loadPage(win);
  mainWin = win;
  // Si la ventana se cierra de verdad, no debe quedar nada sonando escondido
  win.on("closed", () => { mainWin = null; aiCancel(); wallpaper.shutdown(); taskbar.destroy(); app.quit(); });
  win.once("show", () => taskbar.setButtons(win, false, command));
  taskbar.createTray(path.join(__dirname, "icon.ico"), openApp);
  win.on("minimize", () => { if (hasPlayed && Date.now() > ignoreMinimizeUntil) toMini(); });
  // La X muestra la pestaña flotante, donde se elige minimizar o cerrar del todo.
  // Si ya estaba minimizada (cerrar desde la barra de tareas), se cierra.
  win.on("close", (e) => {
    if (quitting || !hasPlayed || win.isMinimized()) return;
    e.preventDefault();
    wallpaper.stop(); // cerrar la app también quita la escena del escritorio
    toMini();
  });
  win.once("ready-to-show", () => win.show());
}

// Abrir la app otra vez muestra la que ya está sonando
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", openApp);
  app.whenReady().then(createWindow);
}
app.on("before-quit", () => { quitting = true; wallpaper.shutdown(); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// Open individual files
ipcMain.handle("open-files", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Audio/Video", extensions: ["mp3","mp4","wav","flac","ogg","aac","m4a","webm","mkv","avi","opus"] }],
  });
  return result.filePaths;
});

// Open folder via dialog — returns { folderPath, paths }
ipcMain.handle("open-folder", async () => {
  const result = await dialog.showOpenDialog({ properties: ["openDirectory"] });
  if (result.canceled || !result.filePaths.length) return { folderPath: null, paths: [] };
  const folder = result.filePaths[0];
  return { folderPath: folder, paths: getFilesFromFolder(folder) };
});

// Load folder by path (used on startup to reload saved folder)
ipcMain.handle("open-folder-path", async (_, folderPath) => {
  return getFilesFromFolder(folderPath);
});

// Sincronía con IA: programas aparte, uno a la vez
let aiJob = null;
const aiCancel = () => { aiJob?.abort(); aiJob = null; };
ipcMain.on("ai-cancel", aiCancel);
ipcMain.handle("ai-run", async (event, { path: file, lines, synced }) => {
  aiCancel();
  const job = aiJob = new AbortController();
  try {
    const result = await whisper.sync({
      file, lines, synced, signal: job.signal,
      bin: app.isPackaged ? path.join(process.resourcesPath, "bin") : path.join(__dirname, "vendor"),
      dir: path.join(app.getPath("userData"), "ia"),
      onStatus: (text) => { if (!job.signal.aborted && !event.sender.isDestroyed()) event.sender.send("ai-status", text); },
    });
    return { lines: result };
  } catch (e) {
    return job.signal.aborted ? { cancelled: true } : { error: String(e.message || e) };
  }
});
app.on("before-quit", aiCancel);

// Título, artista, álbum y carátula de un archivo
ipcMain.handle("read-metadata", async (_, filePath) =>
  AUDIO_EXTS.includes(path.extname(filePath).toLowerCase()) ? readMetadata(filePath) : {});

// Modo escritorio
ipcMain.handle("wallpaper-start", async () => {
  try {
    await wallpaper.start(w => loadPage(w, "wallpaper"), path.join(__dirname, "preload.js"),
      () => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("wallpaper-closed"); });
    toMini(); // así la vista previa de la barra muestra la tarjeta, con controles
    return { ok: true };
  } catch (e) { return { ok: false, error: String(e.message).slice(0, 400) }; }
});
ipcMain.handle("wallpaper-stop", () => wallpaper.stop());
ipcMain.on("player-state", (_, state) => { wallpaper.send(state); taskbar.send(state); });
ipcMain.on("player-command", (_, c) => {
  if (c.type === "open") openApp();
  else if (c.type === "quit") app.quit();
  else if (c.type === "minimize") {
    // Oculta solo la pestaña: la app queda minimizada en la barra
    taskbar.hideMini();
    if (mainWin && !mainWin.isVisible()) {
      ignoreMinimizeUntil = Date.now() + 800;
      mainWin.minimize();
    }
  } else command(c.type, c.value);
});
ipcMain.on("playing", (_, value) => {
  playing = value;
  hasPlayed ||= value;
  for (const w of [mainWin, taskbar.getMini()]) if (w) taskbar.setButtons(w, playing, command);
});
ipcMain.handle("toggle-mini", () => toMini());

ipcMain.handle("find-cover", (_, name) => findCover(name));
