import { useEffect, useRef, useState } from "react";

/* Modo escenario: fondo en movimiento + letra animada palabra por palabra */
const PALETTES = [
  ["#ff2d75","#7b2ff7","#12002b","#ffffff"],
  ["#00c2ff","#0047ff","#020b2e","#eaffff"],
  ["#ffb000","#ff4d00","#2b0a00","#fff6d6"],
  ["#1de9a0","#007a78","#00141a","#f0fff8"],
];
const STYLES = ["linea", "gigante", "escalera", "onda"];

// Inicio de cada palabra. Con marcas <mm:ss.xx> es exacto; si no, se reparte
// según las sílabas y el tiempo disponible hasta la siguiente línea.
function wordStarts(line, nextTime, synced) {
  if (line.words) return line.words;
  const weights = line.text.split(/\s+/).map(w =>
    Math.max(1, (w.match(/[aeiouyáéíóúü]+/gi) || []).length));
  const total = weights.reduce((a, b) => a + b, 0);
  const gap = (nextTime ?? line.time + total * 0.35 + 1) - line.time;
  const span = synced ? Math.min(gap * 0.92, total * 0.38 + 0.3) : gap * 0.9;
  let acc = 0;
  return weights.map(w => { const at = line.time + (acc / total) * span; acc += w; return at; });
}

// Color promedio de la carátula, para teñir el fondo
function useCoverColor(cover) {
  const [color, setColor] = useState(null);
  useEffect(() => {
    setColor(null);
    if (!cover) return;
    let alive = true;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0, 1, 1);
      const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
      if (alive) setColor(`rgb(${r},${gr},${b})`);
    };
    img.src = cover;
    return () => { alive = false; };
  }, [cover]);
  return color;
}

export default function Stage({ lines, mediaRef, title, artist, cover, loading, playing, onClose, offset = 0, synced = true, wallpaper = false }) {
  const [pos, setPos] = useState({ line: -1, word: 0 });
  const rootRef = useRef();
  const coverColor = useCoverColor(cover);

  useEffect(() => {
    let id;
    const tick = () => {
      const t = (mediaRef.current?.currentTime || 0) + offset;
      let line = -1;
      for (let i = 0; i < lines.length; i++) if (t >= lines[i].time) line = i;
      let word = 0;
      if (line >= 0) {
        const starts = wordStarts(lines[line], lines[line + 1]?.time, synced);
        for (let i = 0; i < starts.length; i++) if (t >= starts[i]) word = i;
      }
      setPos(p => (p.line === line && p.word === word ? p : { line, word }));
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [mediaRef, lines, offset, synced]);

  useEffect(() => {
    if (wallpaper) return;
    rootRef.current?.requestFullscreen?.().catch(() => {});
    const onKey = e => { if (e.key === "Escape") onClose(); };
    const onFs = () => { if (!document.fullscreenElement) onClose(); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const [a, b, dark, ink] = PALETTES[Math.floor(Math.max(0, pos.line) / 4) % PALETTES.length];
  const style = STYLES[Math.max(0, pos.line) % STYLES.length];
  const words = lines[pos.line]?.text.split(/\s+/) || [];
  const shown = style === "gigante" ? [[words[pos.word], pos.word]] : words.slice(0, pos.word + 1).map((w, i) => [w, i]);

  return (
    <div ref={rootRef} onDoubleClick={wallpaper ? undefined : onClose} style={{ position:"fixed", inset:0, zIndex:200, overflow:"hidden", background:dark, transition:"background 1.2s", fontFamily:"'Syne',sans-serif" }}>
      <style>{`
        @keyframes stDrift{0%{transform:translate(-12%,-8%) rotate(0) scale(1)}50%{transform:translate(14%,10%) rotate(180deg) scale(1.3)}100%{transform:translate(-12%,-8%) rotate(360deg) scale(1)}}
        @keyframes stPop{from{opacity:0;transform:translateY(30px) scale(.6);filter:blur(10px)}to{opacity:1;transform:none;filter:blur(0)}}
        @keyframes stWave{0%,100%{translate:0 -.12em}50%{translate:0 .12em}}
      `}</style>
      {[a, b, coverColor || a].map((c, i) => (
        <div key={i} style={{ position:"absolute", width:"70vmax", height:"60vmax", left:["-15%","45%","15%"][i], top:["-20%","30%","45%"][i], borderRadius:"42% 58% 63% 37%", background:c, opacity:0.7, filter:"blur(70px)", transition:"background 1.2s", animation:`stDrift ${14 + i * 6}s linear infinite ${i === 1 ? "reverse" : ""}`, animationPlayState:playing ? "running" : "paused" }} />
      ))}
      <div key={pos.line} style={{ position:"absolute", inset:0, display:"flex", flexDirection:style === "escalera" ? "column" : "row", flexWrap:style === "escalera" ? "nowrap" : "wrap", alignItems:"center", alignContent:"center", justifyContent:"center", gap:style === "escalera" ? 0 : "0 .3em", padding:"6vmin", textAlign:"center", color:ink, fontWeight:800, lineHeight:1.1, textShadow:"0 6px 30px rgba(0,0,0,.35)", fontSize:style === "gigante" ? "14vmin" : style === "escalera" ? `min(9vmin, ${70 / (words.length || 1)}vh)` : "9vmin" }}>
        {shown.map(([w, i]) => (
          <span key={i} style={{ display:"inline-block", animation:"stPop .16s ease-out both" }}>
            <span style={{ display:"inline-block", opacity:i === pos.word ? 1 : 0.6, marginLeft:style === "escalera" ? `${(i - words.length / 2) * 1.2}em` : 0, animation:style === "onda" ? `stWave 1.2s ease-in-out ${i * 0.12}s infinite` : "none" }}>{w}</span>
          </span>
        ))}
        {!words.length && (
          <div>
            {cover && <img src={cover} alt="" style={{ width:"32vmin", height:"32vmin", objectFit:"cover", borderRadius:24, display:"block", margin:"0 auto 4vmin" }} />}
            <div style={{ fontSize:"0.7em" }}>{title || "Sin canción"}</div>
            <div style={{ fontSize:"0.35em", opacity:0.6, marginTop:12 }}>{loading ? "Buscando letra..." : artist}</div>
          </div>
        )}
      </div>
      {!wallpaper && <div style={{ position:"absolute", bottom:16, width:"100%", textAlign:"center", color:"rgba(255,255,255,.35)", fontSize:"0.7rem" }}>Esc o doble clic para salir · [ ] ajustan la sincronía</div>}
    </div>
  );
}
