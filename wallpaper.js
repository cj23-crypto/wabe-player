// Fondo de escritorio en Windows: coloca una ventana detrás de los iconos.
// Usa PowerShell para llamar a la API de Windows, sin módulos nativos.
const { BrowserWindow, screen } = require("electron");
const { execFile, execFileSync } = require("child_process");

const API = `
$ErrorActionPreference = 'Stop'
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class W {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr SetParent(IntPtr c, IntPtr p);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int ht, bool r);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool SystemParametersInfo(uint a, uint p, StringBuilder v, uint f);
}
"@
`;
const attachScript = (hwnd) => API + `
[W]::SetProcessDPIAware() | Out-Null
$zero = [IntPtr]::Zero
$progman = [W]::FindWindow('Progman', $null)
$r = $zero
[W]::SendMessageTimeout($progman, 0x052C, [IntPtr]0xD, [IntPtr]1, 0, 1000, [ref]$r) | Out-Null
# Windows 11 24H2 o más nuevo: WorkerW es hijo de Progman
$worker = [W]::FindWindowEx($progman, $zero, 'WorkerW', $null)
if ($worker -eq $zero) {
  # Versiones anteriores: WorkerW que sigue a la ventana con los iconos
  [W]::EnumWindows({ param($h, $l)
    if ([W]::FindWindowEx($h, [IntPtr]::Zero, 'SHELLDLL_DefView', $null) -ne [IntPtr]::Zero) {
      $script:worker = [W]::FindWindowEx([IntPtr]::Zero, $h, 'WorkerW', $null)
    }
    return $true
  }, $zero) | Out-Null
}
if ($worker -eq $zero) { throw 'No se encontro la capa del escritorio' }
$win = [IntPtr]${hwnd}
[W]::SetParent($win, $worker) | Out-Null
# Monitor principal (las coordenadas son relativas a todo el escritorio virtual)
[W]::MoveWindow($win, -[W]::GetSystemMetrics(76), -[W]::GetSystemMetrics(77), [W]::GetSystemMetrics(0), [W]::GetSystemMetrics(1), $true) | Out-Null
`;
// Primero suelta la ventana del escritorio y luego repinta el fondo de siempre
const detachScript = (hwnd) => API + `
[W]::SetParent([IntPtr]${hwnd}, [IntPtr]::Zero) | Out-Null
$path = New-Object System.Text.StringBuilder 520
[W]::SystemParametersInfo(0x73, 520, $path, 0) | Out-Null
if ($path.Length -gt 0) { [W]::SystemParametersInfo(20, 0, $path, 0) | Out-Null }
`;
const psArgs = (script) => ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")];
const hwndOf = (w) => {
  const h = w.getNativeWindowHandle();
  return h.length === 8 ? h.readBigUInt64LE().toString() : String(h.readUInt32LE());
};

const exec = (script) => new Promise((resolve, reject) => {
  execFile("powershell.exe", psArgs(script),
    { windowsHide: true, timeout: 30000 },
    (err, _out, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve()));
});

let queue = Promise.resolve();
const run = (script) => {
  const result = queue.then(() => exec(script));
  queue = result.catch(() => {});
  return result;
};

let win = null;
let starting = null;

function start(load, preload, onClosed) {
  // Si se pulsa dos veces mientras abre, se espera al mismo intento
  starting ||= open(load, preload, onClosed).finally(() => { starting = null; });
  return starting;
}
async function open(load, preload, onClosed) {
  if (process.platform !== "win32") throw new Error("El modo escritorio solo funciona en Windows");
  if (win) return;
  const { bounds } = screen.getPrimaryDisplay();
  const w = new BrowserWindow({
    ...bounds, frame: false, show: false, focusable: false, skipTaskbar: true,
    resizable: false, movable: false, backgroundColor: "#000000",
    webPreferences: { preload, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win = w;
  w.on("closed", () => { if (win === w) win = null; onClosed(); });
  try {
    await load(w);
    await run(attachScript(hwndOf(w)));
    w.showInactive();
  } catch (e) {
    w.destroy();
    throw e;
  }
}
async function stop() {
  const w = win;
  if (!w) return;
  win = null;
  w.hide();
  await run(detachScript(hwndOf(w))).catch(() => {});
  if (!w.isDestroyed()) w.destroy();
}
// Al salir de la app no hay tiempo para esperar: se hace en el momento
function shutdown() {
  const w = win;
  if (!w || w.isDestroyed()) return;
  win = null;
  try { execFileSync("powershell.exe", psArgs(detachScript(hwndOf(w))), { windowsHide: true, timeout: 15000 }); } catch {}
  w.destroy();
}
const send = (state) => win?.webContents.send("player-state", state);

module.exports = { start, stop, shutdown, send };
