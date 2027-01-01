// Sincronía con IA: ffmpeg saca el audio y whisper.cpp (programa aparte) pone los tiempos
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const { alignWords } = require("./align");

const MODEL = "ggml-small-q5_1.bin";
const MODEL_URL = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/" + MODEL;

async function getModel(dir, onStatus, signal) {
  const file = path.join(dir, MODEL);
  if (fs.existsSync(file)) return;
  onStatus("Descargando el modelo (solo la primera vez)...");
  const res = await fetchFile(MODEL_URL, { signal });
  if (!res.ok) throw new Error("no se pudo descargar el modelo (" + res.status + ")");
  const total = +res.headers.get("content-length");
  let done = 0, shown = -1;
  const count = async function* (source) {
    for await (const chunk of source) {
      done += chunk.length;
      const pct = total ? Math.floor(100 * done / total) : 0;
      if (pct !== shown) onStatus("Descargando el modelo " + (shown = pct) + "%");
      yield chunk;
    }
  };
  await pipeline(Readable.fromWeb(res.body), count, fs.createWriteStream(file + ".parte"));
  if (total && done !== total) throw new Error("la descarga quedó incompleta");
  fs.renameSync(file + ".parte", file);
}
// Electron 28 trae fetch en Node; net.fetch respeta además el proxy de Windows
const fetchFile = (...args) => (process.versions.electron ? require("electron").net.fetch : fetch)(...args);

const exe = (name) => (process.platform === "win32" ? name + ".exe" : name);

function run(program, args, cwd, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd, windowsHide: true, signal });
    let log = "";
    child.stderr.on("data", d => { log = (log + d).slice(-600); });
    child.stdout.resume();
    child.on("error", reject);
    child.on("close", code => (code === 0 ? resolve() : reject(new Error(`${path.basename(program)} falló (${code}): ${log.trim().split("\n").pop()}`))));
  });
}

// bin: carpeta de los programas; dir: carpeta de trabajo y del modelo
async function sync({ file, lines, synced, bin, dir, onStatus, signal }) {
  fs.mkdirSync(dir, { recursive: true });
  await getModel(dir, onStatus, signal);
  // Nombres relativos: whisper falla con rutas que tengan acentos
  const id = "t" + Date.now();
  try {
    onStatus("Preparando el audio...");
    await run(path.join(bin, exe("ffmpeg")), ["-y", "-i", file, "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", id + ".wav"], dir, signal);
    onStatus("Escuchando la canción... (puede tardar unos minutos)");
    const threads = String(Math.max(1, Math.min(8, os.cpus().length - 1)));
    await run(path.join(bin, exe("whisper-cli")), ["-m", MODEL, "-f", id + ".wav", "-l", "auto", "-t", threads, "-ml", "1", "-sow", "-oj", "-of", id], dir, signal);
    const out = JSON.parse(fs.readFileSync(path.join(dir, id + ".json"), "utf8"));
    const heard = out.transcription.map(s => ({ text: s.text, start: s.offsets.from / 1000 }));
    return alignWords(lines, heard, synced);
  } finally {
    for (const ext of [".wav", ".json"]) fs.rmSync(path.join(dir, id + ext), { force: true });
  }
}

module.exports = { sync };
