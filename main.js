const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const { readMetadata } = require("./metadata");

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

function createWindow() {
  const win = new BrowserWindow({
    width: 1100, height: 720, minWidth: 360, minHeight: 600,
    backgroundColor: "#0a0a0f",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      // Solo en desarrollo: la página viene de localhost y necesita abrir archivos locales
      webSecurity: app.isPackaged,
      preload: path.join(__dirname, "preload.js"),
    },
    title: "Wave Player",
    show: false,
  });
  win.setMenuBarVisibility(false);
  // En desarrollo se usa el servidor de Vite; instalado, los archivos compilados
  if (app.isPackaged) win.loadFile(path.join(process.resourcesPath, "dist", "index.html"));
  else win.loadURL("http://localhost:5173");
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
