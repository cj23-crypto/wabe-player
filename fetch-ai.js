// Antes de compilar: junta en vendor/ los programas de la sincronía con IA
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const URL_WHISPER = "https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip";

(async () => {
  if (process.platform !== "win32") return console.log("Sincronía con IA: solo se empaqueta en Windows");
  fs.rmSync("vendor", { recursive: true, force: true });
  fs.mkdirSync("vendor/zip", { recursive: true });
  const res = await fetch(URL_WHISPER);
  if (!res.ok) throw new Error("No se pudo bajar whisper.cpp: " + res.status);
  fs.writeFileSync("vendor/whisper.zip", Buffer.from(await res.arrayBuffer()));
  execFileSync(path.join(process.env.SystemRoot, "System32", "tar.exe"), ["-xf", "vendor/whisper.zip", "-C", "vendor/zip"]);
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const files = walk("vendor/zip").filter(f => /\.dll$|whisper-cli\.exe$/i.test(f));
  if (!files.some(f => /whisper-cli\.exe$/i.test(f))) throw new Error("El zip no trae whisper-cli.exe");
  for (const f of files) fs.copyFileSync(f, path.join("vendor", path.basename(f)));
  fs.copyFileSync(require("ffmpeg-static"), "vendor/ffmpeg.exe");
  fs.rmSync("vendor/zip", { recursive: true, force: true });
  fs.rmSync("vendor/whisper.zip");
  console.log("Listo:", fs.readdirSync("vendor").join(", "));
})().catch(e => { console.error(e); process.exit(1); });
