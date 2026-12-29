const { contextBridge, ipcRenderer } = require("electron");
const on = (channel, fn) => {
  const h = (_, data) => fn(data);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};
contextBridge.exposeInMainWorld("electronAPI", {
  openFiles:      () => ipcRenderer.invoke("open-files"),
  openFolder:     () => ipcRenderer.invoke("open-folder"),
  openFolderPath: (p) => ipcRenderer.invoke("open-folder-path", p),
  aiRun:          (input) => ipcRenderer.invoke("ai-run", input),
  aiCancel:       () => ipcRenderer.send("ai-cancel"),
  aiJob:          () => ipcRenderer.invoke("ai-job"),
  aiProgress:     (text) => ipcRenderer.send("ai-progress", text),
  aiDone:         (result) => ipcRenderer.send("ai-done", result),
  onAiStatus:     (fn) => on("ai-status", fn),
  readAudio:      (p) => ipcRenderer.invoke("read-audio", p),
  readMetadata:   (p) => ipcRenderer.invoke("read-metadata", p),
  startWallpaper: () => ipcRenderer.invoke("wallpaper-start"),
  stopWallpaper:  () => ipcRenderer.invoke("wallpaper-stop"),
  toggleMini:     () => ipcRenderer.invoke("toggle-mini"),
  sendState:      (s) => ipcRenderer.send("player-state", s),
  sendPlaying:    (p) => ipcRenderer.send("playing", p),
  playerCommand:  (c) => ipcRenderer.send("player-command", c),
  onWallpaperClosed: (fn) => on("wallpaper-closed", fn),
  findCover:         (name) => ipcRenderer.invoke("find-cover", name),
  onAppEnter:        (fn) => on("app-enter", fn),
  onMiniVisible:     (fn) => on("mini-visible", fn),
  onPlayerCommand:   (fn) => on("player-command", fn),
  onPlayerState:     (fn) => on("player-state", fn),
});
