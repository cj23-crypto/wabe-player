/* Sincronía con IA: Whisper escucha la canción en este equipo y pone el tiempo
   de cada palabra. La letra (bien escrita) sigue siendo la que ya teníamos. */
const LIBRARY = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";
const MODEL = "onnx-community/whisper-small_timestamped";

const WORKER = `
let asr;
onmessage = async ({ data: { audio, language } }) => {
  try {
    if (!asr) {
      const { pipeline, env } = await import("${LIBRARY}");
      env.allowLocalModels = false;
      const files = {};
      asr = await pipeline("automatic-speech-recognition", "${MODEL}", {
        dtype: "q8", device: "wasm",
        progress_callback: (p) => {
          if (p.status !== "progress" || !p.total) return;
          files[p.file] = [p.loaded, p.total];
          const [a, b] = Object.values(files).reduce(([x, y], [l, t]) => [x + l, y + t], [0, 0]);
          postMessage({ status: "Descargando el modelo " + Math.round(100 * a / b) + "%" });
        },
      });
    }
    postMessage({ status: "Escuchando la canción... (puede tardar unos minutos)" });
    const out = await asr(audio, { language, task: "transcribe", return_timestamps: "word", chunk_length_s: 30, stride_length_s: 5 });
    postMessage({ words: out.chunks.map(c => ({ text: c.text, start: c.timestamp[0] })) });
  } catch (e) { postMessage({ error: String(e.message || e) }); }
};`;

let worker = null;
const stopWorker = () => { worker?.terminate(); worker = null; };

// Whisper no adivina el idioma aquí: se deduce de la letra
function guessLanguage(text) {
  const words = text.toLowerCase().split(/[^\p{L}']+/u);
  const common = {
    spanish: "que de el la y en los no me te un por con yo tu pero como",
    english: "the you and to i me my it in of is that on your don't",
    portuguese: "que não eu você o a e do da em um uma pra meu",
    french: "je tu le la les et de un une pas que moi est dans",
  };
  const score = (list) => { const set = new Set(list.split(" ")); return words.filter(w => set.has(w)).length; };
  return Object.keys(common).reduce((best, k) => (score(common[k]) > score(common[best]) ? k : best), "spanish");
}

async function decode(data) {
  const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(data); // ya sale a 16 kHz
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / audio.numberOfChannels;
  }
  return mono;
}

function listen(audio, language, onStatus, signal) {
  return new Promise((resolve, reject) => {
    if (!worker) worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" })), { type: "module" });
    const fail = (message) => { stopWorker(); reject(new Error(message)); };
    const abort = () => fail("cancelado");
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = (e) => fail(e.message || "no se pudo iniciar la IA");
    worker.onmessage = ({ data }) => {
      if (data.status) return onStatus(data.status);
      signal.removeEventListener("abort", abort);
      if (data.error) fail(data.error); else resolve(data.words);
    };
    worker.postMessage({ audio, language }, [audio.buffer]);
  });
}

const clean = (w) => w.toLowerCase().normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "");
function alike(a, b) {
  if (a === b) return true;
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, errors = 0; // como mucho una letra distinta
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++errors > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return true;
}

// Empareja la letra con lo que oyó la IA. Devuelve null si coincide demasiado poco.
export function alignWords(lines, heard, synced = true) {
  const lyric = lines.flatMap((l, line) => l.text.split(/\s+/).map(w => ({ line, word: clean(w), time: null })));
  const said = heard.map(h => ({ word: clean(h.text), start: h.start })).filter(h => h.word && Number.isFinite(h.start));
  const n = lyric.length, m = said.length, width = m + 1;
  if (!n || !m) return null;
  // Coincidencia en orden más larga (las palabras largas pesan más)
  const score = new Float32Array((n + 1) * width);
  const value = (i, j) => {
    const a = lyric[i], b = said[j];
    if (!a.word || !alike(a.word, b.word)) return 0;
    if (synced && Math.abs(b.start - lines[a.line].time) > 20) return 0; // no saltar a otro coro
    return Math.min(a.word.length, 6);
  };
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) {
      const v = value(i - 1, j - 1);
      score[i * width + j] = Math.max(score[(i - 1) * width + j], score[i * width + j - 1], v ? score[(i - 1) * width + j - 1] + v : 0);
    }
  for (let i = n, j = m; i && j;) {
    const v = value(i - 1, j - 1);
    if (v && score[i * width + j] === score[(i - 1) * width + j - 1] + v) { lyric[i - 1].time = said[j - 1].start; i--; j--; }
    else if (score[(i - 1) * width + j] >= score[i * width + j - 1]) i--;
    else j--;
  }
  let matched = 0;
  const found = lines.map((_, line) => {
    const words = lyric.filter(w => w.line === line);
    const hits = words.filter(w => w.time !== null);
    // una sola palabra corta suelta no basta para mover el verso
    if (hits.length < Math.ceil(words.length / 3) || (hits.length === 1 && words.length > 1 && hits[0].word.length < 4)) return null;
    matched += hits.length;
    const times = words.map(w => w.time);
    const first = times.findIndex(t => t !== null);
    for (let i = first - 1; i >= 0; i--) times[i] = times[i + 1] - 0.3;
    for (let i = first + 1; i < times.length; i++) {
      if (times[i] !== null) continue;
      let next = i; while (next < times.length && times[next] === null) next++;
      times[i] = next < times.length ? times[i - 1] + (times[next] - times[i - 1]) / (next - i + 1) : times[i - 1] + 0.35;
    }
    return times;
  });
  if (matched < n * 0.3) return null;
  // Los versos sin coincidencia se corren lo mismo que los demás
  const shifts = found.map((t, i) => (t ? t[0] - lines[i].time : null)).filter(s => s !== null).sort((a, b) => a - b);
  const shift = synced ? shifts[Math.floor(shifts.length / 2)] || 0 : 0;
  let last = 0;
  return lines.map((l, i) => {
    const words = found[i]?.map(t => (last = Math.max(last, t))) || null;
    const time = words ? words[0] : (last = Math.max(last + 0.2, l.time + shift));
    return { time, text: l.text.split(/\s+/).join(" "), words };
  });
}

export async function aiSync({ data, lines, synced, onStatus, signal }) {
  onStatus("Preparando el audio...");
  const audio = await decode(data);
  if (signal.aborted) throw new Error("cancelado");
  const heard = await listen(audio, guessLanguage(lines.map(l => l.text).join(" ")), onStatus, signal);
  return alignWords(lines, heard, synced);
}
