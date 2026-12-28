const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const { readMetadata } = require("./metadata");
const wallpaper = require("./wallpaper");
const taskbar = require("./taskbar");

// Sin esto, Windows puede dejar de pintar ventanas que cree tapadas (el fondo)
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");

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
const openMini = () => taskbar.toggleMini(w => loadPage(w, "mini"), path.join(__dirname, "preload.js"),
  (visible) => mainWin?.webContents.send("mini-visible", visible));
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
  win.on("closed", () => { mainWin = null; wallpaper.stop(); taskbar.destroy(); });
  win.once("show", () => taskbar.setButtons(win, false, command));
  taskbar.createTray(path.join(__dirname, "icon.ico"), openMini);
  win.once("ready-to-show", () => win.show());
}

app.whenReady().then(createWindow);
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

// Título, artista, álbum y carátula de un archivo
ipcMain.handle("read-metadata", async (_, filePath) =>
  AUDIO_EXTS.includes(path.extname(filePath).toLowerCase()) ? readMetadata(filePath) : {});

// Modo escritorio
ipcMain.handle("wallpaper-start", async () => {
  try {
    await wallpaper.start(w => loadPage(w, "wallpaper"), path.join(__dirname, "preload.js"),
      () => mainWin?.webContents.send("wallpaper-closed"));
    return { ok: true };
  } catch (e) { return { ok: false, error: String(e.message).slice(0, 400) }; }
});
ipcMain.handle("wallpaper-stop", () => wallpaper.stop());
ipcMain.on("player-state", (_, state) => { wallpaper.send(state); taskbar.send(state); });
ipcMain.on("player-command", (_, c) => command(c.type, c.value));
ipcMain.on("playing", (_, playing) => { if (mainWin) taskbar.setButtons(mainWin, playing, command); });
ipcMain.handle("toggle-mini", () => openMini());
