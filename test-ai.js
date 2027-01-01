// Prueba real en Windows: un video con voz en una carpeta con acentos
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { sync } = require("./whisper");

(async () => {
  const music = path.resolve("prueba música");
  fs.mkdirSync(music, { recursive: true });
  const res = await fetch("https://raw.githubusercontent.com/ggml-org/whisper.cpp/v1.9.2/samples/jfk.wav");
  fs.writeFileSync(path.join(music, "voz.wav"), Buffer.from(await res.arrayBuffer()));
  const file = path.join(music, "canción #1.mp4");
  execFileSync(path.resolve("vendor/ffmpeg.exe"), ["-y", "-f", "lavfi", "-i", "color=black:s=64x64:d=11", "-i", path.join(music, "voz.wav"), "-shortest", file]);
  const lines = [{ time: 0, text: "And so my fellow Americans" }, { time: 4, text: "ask not what your country can do for you" }, { time: 8, text: "ask what you can do for your country" }];
  const start = Date.now();
  const out = await sync({ file, lines, synced: true, bin: path.resolve("vendor"), dir: path.resolve("modelo ñ"), onStatus: s => { if (!/%/.test(s)) console.log(s); }, signal: new AbortController().signal });
  console.log("segundos:", (Date.now() - start) / 1000, JSON.stringify(out));
  if (!out || out.some(l => !l.words)) throw new Error("La IA no sincronizó todos los versos");
})().catch(e => { console.error(e); process.exit(1); });
