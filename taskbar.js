// Mini reproductor (bandeja) y botones en la vista previa de la barra de tareas
const { BrowserWindow, Tray, Menu, nativeImage, screen, app } = require("electron");

// Iconos dibujados en memoria: no hacen falta archivos
function icon(name) {
  const N = 32, buf = Buffer.alloc(N * N * 4);
  const tri = (x, y, x0, x1, dir) => { // triángulo apuntando a la derecha (dir 1) o izquierda (-1)
    if (x < x0 || x > x1) return false;
    const k = dir === 1 ? (x1 - x) / (x1 - x0) : (x - x0) / (x1 - x0);
    return Math.abs(y - 16) <= 10 * k;
  };
  const rect = (x, y, x0, x1) => x >= x0 && x <= x1 && y >= 6 && y <= 26;
  const shapes = {
    play: (x, y) => tri(x, y, 9, 26, 1),
    pause: (x, y) => rect(x, y, 8, 13) || rect(x, y, 19, 24),
    prev: (x, y) => rect(x, y, 6, 9) || tri(x, y, 10, 26, -1),
    next: (x, y) => rect(x, y, 23, 26) || tri(x, y, 6, 22, 1),
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      if (shapes[name](x, y)) buf.fill(255, (y * N + x) * 4, (y * N + x) * 4 + 4);
  return nativeImage.createFromBitmap(buf, { width: N, height: N });
}

function setButtons(main, playing, command) {
  if (process.platform !== "win32" || main.isDestroyed()) return;
  main.setThumbarButtons([
    { tooltip: "Anterior", icon: icon("prev"), click: () => command("prev") },
    { tooltip: playing ? "Pausar" : "Reproducir", icon: icon(playing ? "pause" : "play"), click: () => command("toggle") },
    { tooltip: "Siguiente", icon: icon("next"), click: () => command("next") },
  ]);
}

let mini = null, tray = null, hiddenAt = 0;

function toggleMini(load, preload, onVisible) {
  if (mini && !mini.isDestroyed()) {
    // Al pulsar el icono la ventana ya perdió el foco y se ocultó: no reabrirla
    if (mini.isVisible()) return mini.hide();
    if (Date.now() - hiddenAt < 300) return;
  } else {
    mini = new BrowserWindow({
      width: 620, height: 340, frame: false, show: false, resizable: false, skipTaskbar: true,
      alwaysOnTop: true, backgroundColor: "#140a2e",
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false },
    });
    mini.on("blur", () => mini.hide());
    mini.on("hide", () => { hiddenAt = Date.now(); onVisible(false); });
    mini.on("closed", () => { mini = null; });
    load(mini);
  }
  const { workArea: a } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  mini.setPosition(a.x + a.width - 632, a.y + a.height - 352);
  mini.show();
  onVisible(true);
}

function createTray(iconPath, open) {
  if (tray) return;
  tray = new Tray(iconPath);
  tray.setToolTip("Wave Player");
  tray.on("click", open);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Mini reproductor", click: open },
    { label: "Salir", click: () => app.quit() },
  ]));
}

const send = (state) => { if (mini && !mini.isDestroyed()) mini.webContents.send("player-state", state); };
const destroy = () => { mini?.destroy(); tray?.destroy(); tray = null; };

module.exports = { setButtons, toggleMini, createTray, send, destroy };
