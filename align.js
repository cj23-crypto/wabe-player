// Empareja la letra (bien escrita) con las palabras y tiempos que oyó la IA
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
function alignWords(lines, heard, synced = true) {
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

module.exports = { alignWords };
