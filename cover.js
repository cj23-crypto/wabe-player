// Busca la carátula en el catálogo público de Apple cuando el archivo no trae una
const cache = new Map();

// "01. Artista - Canción [Video Oficial] (HD)" -> "Artista Canción"
const clean = (name) => name
  .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, " ")
  .replace(/\b(video\s*(oficial|clip)?|official\s*(music\s*)?(video|audio)|audio\s*oficial|videoclip|lyrics?|letra|hd|4k)\b/gi, " ")
  .replace(/^\s*\d+[\s._-]+/, "")
  .replace(/[_|–—-]+/g, " ")
  .replace(/\s+/g, " ")
  .trim();

async function findCover(name) {
  const term = clean(String(name || ""));
  if (!term) return null;
  if (cache.has(term)) return cache.get(term);
  try {
    const signal = AbortSignal.timeout(8000);
    const res = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=1&term=${encodeURIComponent(term)}`, { signal });
    if (!res.ok) return null;
    const art = (await res.json()).results?.[0]?.artworkUrl100;
    let cover = null;
    if (art) {
      const img = await fetch(art.replace("100x100", "600x600"), { signal });
      if (!img.ok) return null;
      cover = `data:${img.headers.get("content-type") || "image/jpeg"};base64,${Buffer.from(await img.arrayBuffer()).toString("base64")}`;
    }
    cache.set(term, cover);
    return cover;
  } catch {
    return null; // sin internet: se queda el icono
  }
}

module.exports = { findCover, clean };
