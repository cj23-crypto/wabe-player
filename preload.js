const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("electronAPI", {
  openFiles:      () => ipcRenderer.invoke("open-files"),
  openFolder:     () => ipcRenderer.invoke("open-folder"),
  openFolderPath: (p) => ipcRenderer.invoke("open-folder-path", p),
  readMetadata:   (p) => ipcRenderer.invoke("read-metadata", p),
  startWallpaper: () => ipcRenderer.invoke("wallpaper-start"),
  stopWallpaper:  () => ipcRenderer.invoke("wallpaper-stop"),
  sendWallpaper:  (s) => ipcRenderer.send("wallpaper-state", s),
  onWallpaperClosed: (fn) => { ipcRenderer.on("wallpaper-closed", fn); return () => ipcRenderer.removeListener("wallpaper-closed", fn); },
  onWallpaperState:  (fn) => { const h = (_, s) => fn(s); ipcRenderer.on("wallpaper-state", h); return () => ipcRenderer.removeListener("wallpaper-state", h); },
});
