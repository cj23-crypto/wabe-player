import { useEffect, useMemo, useRef, useState } from "react";
import Controls from "./Controls.jsx";
import Space from "./Space.jsx";
import { coverPalettes } from "./colors.js";

/* Modo escenario: letra cinética en 3D o tarjeta de reproductor */
// [color 1, color 2, fondo, texto, resalte]
const PALETTES = {
  wave:    [["#ff2d75","#7b2ff7","#12002b","#ffffff","#ffd1e8"], ["#00c2ff","#5b2bff","#050a2e","#ffffff","#9fe8ff"]],
  cyber:   [["#ff00aa","#00e5ff","#05000d","#ffffff","#00ffff"], ["#7700ff","#ff00aa","#000000","#ffffff","#ff4fd0"]],
  amber:   [["#e8820a","#8a2f00","#140b02","#ffe9c2","#ffb53d"], ["#ffb000","#a84300","#1c0d00","#fff3d6","#ff8c1a"]],
  nordic:  [["#5ec994","#1f5f7a","#0b1318","#effff7","#8ff0bd"], ["#2e8b8b","#24476b","#0a1016","#eef8ff","#5ec994"]],
  stealth: [["#4a4a4a","#1f1f1f","#000000","#f2f2f2","#ffffff"], ["#333333","#555555","#050505","#dddddd","#ffffff"]],
};
const STYLES = ["foco", "torre", "bloque", "orbita"];
const SYMBOLS = [[/star|estrella/i, "★"], [/love|amor|heart|coraz/i, "♥"], [/fire|fuego/i, "✹"], [/night|noche|moon|luna/i, "☾"], [/sun|sol\b/i, "☀"]];
const fmt = (t) => `${Math.floor((t || 0) / 60)}:${String(Math.floor((t || 0) % 60)).padStart(2, "0")}`;

// Sílabas aproximadas de cada palabra (la última suele alargarse al cantar)
const syllables = (text) => text.split(/\s+/).map(w =>
  Math.max(1, (w.match(/[aeiouyáéíóúü]+/gi) || []).length));

// Ritmo de la canción: segundos por sílaba habituales entre una línea y otra
function songPace(lines) {
  const rates = lines.slice(0, -1)
    .map((l, i) => (lines[i + 1].time - l.time) / syllables(l.text).reduce((a, b) => a + b, 1))
    .filter(r => r > 0).sort((a, b) => a - b);
  return rates.length ? Math.min(0.9, Math.max(0.18, rates[Math.floor(rates.length / 2)])) : 0.4;
}

// Inicio de cada palabra. Con marcas propias o <mm:ss.xx> es exacto; si no, se
// reparte según las sílabas, el ritmo de la canción y el hueco hasta la siguiente línea.
function wordStarts(line, nextTime, pace) {
  if (line.words) return line.words;
  const weights = syllables(line.text);
  weights[weights.length - 1] += 1;
  const total = weights.reduce((a, b) => a + b, 0);
  const gap = (nextTime ?? line.time + total * pace) - line.time;
  // el tope evita estirar la línea cuando después viene un solo instrumental
  const span = Math.min(gap * 0.96, total * pace * 1.25);
  let acc = 0;
  return weights.map(w => { const at = line.time + (acc / total) * span; acc += w; return at; });
}

// Letras que entran una por una
const Letters = ({ text, anim = "stDrop" }) => [...text].map((ch, i) => (
  <span key={i} style={{ display:"inline-block", whiteSpace:"pre", animation:`${anim} .22s cubic-bezier(.2,1.6,.4,1) ${i * 0.008}s both` }}>{ch}</span>
));

function Kinetic({ style, words, word, ink, hi }) {
  const current = words[word] || "";
  const past = words.slice(0, word);
  const big = `min(19vmin, ${130 / Math.max(5, current.length)}vw)`;
  const center = { position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", textAlign:"center", color:ink, fontWeight:800, lineHeight:1.05, perspective:"900px" };
  if (style === "torre") return (
    <div style={center}>
      <div style={{ transformStyle:"preserve-3d", animation:"stSway 5s ease-in-out infinite", fontFamily:"Georgia,serif", textTransform:"uppercase" }}>
        {words.slice(0, word + 1).map((w, i) => (
          <div key={i} style={{ fontSize:`${Math.max(3, 14 - (word - i) * 2.6)}vmin`, color:i === word ? hi : ink, opacity:Math.max(0.3, 1 - (word - i) * 0.18), textShadow:"1px 1px 0 #0006, 3px 3px 0 #0005, 6px 6px 0 #0004, 0 0 30px #0008", animation:"stFly .22s cubic-bezier(.2,1.4,.4,1) both", transition:"font-size .3s, opacity .3s" }}>{w}</div>
        ))}
      </div>
    </div>
  );
  if (style === "bloque") return (
    <div style={{ ...center, fontFamily:"Georgia,serif" }}>
      <div key={word} style={{ position:"absolute", inset:"-20%", background:hi, clipPath:word % 2 ? "polygon(0 0,62% 0,38% 100%,0 100%)" : "polygon(38% 0,100% 0,100% 100%,62% 100%)", opacity:0.3, animation:"stWipe .25s ease-out both" }} />
      <div key={`w${word}`} style={{ position:"relative", fontSize:`min(30vmin, ${150 / Math.max(5, current.length)}vw)`, textShadow:`.05em .05em 0 ${hi}66`, animation:`stSway 3s ease-in-out infinite` }}><Letters text={current} anim="stSpin" /></div>
      <div style={{ position:"relative", fontSize:"3.4vmin", marginTop:"3vmin", opacity:0.75 }}>{past.join(" ")}</div>
    </div>
  );
  if (style === "orbita") {
    const symbol = SYMBOLS.find(([re]) => re.test(words.join(" ")))?.[1] || "✦";
    return (
      <div style={center}>
        <div style={{ position:"absolute", width:"70vmin", height:"70vmin", transformStyle:"preserve-3d", animation:"stOrbit 9s linear infinite" }}>
          {Array.from({ length:14 }, (_, i) => (
            <span key={i} style={{ position:"absolute", left:"50%", top:"50%", fontSize:"6vmin", color:hi, transform:`rotate(${i * 360 / 14}deg) translateY(-35vmin)`, textShadow:`0 0 20px ${hi}` }}>{symbol}</span>
          ))}
        </div>
        <div style={{ position:"relative", display:"flex", flexWrap:"wrap", justifyContent:"center", gap:"0 .3em", fontSize:"7.5vmin", maxWidth:"80vw" }}>
          {words.map((w, i) => <span key={i} style={{ color:i === word ? hi : ink, opacity:i <= word ? 1 : 0.3, transition:"opacity .15s, color .15s" }}>{w}</span>)}
        </div>
      </div>
    );
  }
  // foco: palabra actual grande y las anteriores apiladas arriba
  return (
    <div style={center}>
      {past.slice(-3).map((w, i, list) => (
        <div key={past.length - list.length + i} style={{ fontSize:`${2.6 + i * 1.4}vmin`, opacity:0.3 + i * 0.2, transform:`translateX(${(i % 2 ? 1 : -1) * 4}vmin)`, animation:"stRise .2s ease-out both" }}>{w}</div>
      ))}
      <div key={word} style={{ fontSize:big, textShadow:`0 0 40px ${hi}aa`, animation:"stZoom .22s cubic-bezier(.2,1.5,.4,1) both" }}><Letters text={current} /></div>
    </div>
  );
}

function Card({ lines, line, title, artist, cover, loading, playing, mediaRef, onPrev, onToggle, onNext, hi, controls }) {
  const bar = useRef(), time = useRef(), active = useRef(), list = useRef();
  useEffect(() => {
    let id;
    const tick = () => {
      const m = mediaRef.current, d = m?.duration, t = m?.currentTime || 0;
      if (bar.current) bar.current.style.width = `${d ? Math.min(100, (t / d) * 100) : 0}%`;
      if (time.current) time.current.textContent = `${fmt(t)} / ${fmt(d)}`;
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [mediaRef]);
  useEffect(() => {
    const box = list.current, el = active.current;
    box?.scrollTo({ top:el ? el.offsetTop - (box.clientHeight - el.offsetHeight) / 2 : 0, behavior:"smooth" });
  }, [line, lines]);
  return (
    <div onDoubleClick={e => e.stopPropagation()} style={{ position:"absolute", inset:"12vh 10vw", display:"flex", gap:"4vw", padding:"5vmin", borderRadius:28, background:"rgba(0,0,0,.28)", border:"1px solid rgba(255,255,255,.18)", backdropFilter:"blur(30px)", boxShadow:"0 40px 90px rgba(0,0,0,.5)", color:"#fff", animation:"stCard .7s cubic-bezier(.2,1.3,.4,1) both" }}>
      <div style={{ width:"32%", display:"flex", flexDirection:"column", justifyContent:"center" }}>
        {cover ? <img src={cover} alt="" style={{ width:"100%", aspectRatio:"1", objectFit:"cover", borderRadius:18, boxShadow:"0 20px 40px rgba(0,0,0,.45)", transform:playing ? "scale(1)" : "scale(.9)", transition:"transform .5s cubic-bezier(.2,1.6,.4,1)" }} />
          : <div style={{ width:"100%", aspectRatio:"1", borderRadius:18, background:"rgba(255,255,255,.1)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:"10vmin" }}>♫</div>}
        <div style={{ fontWeight:700, fontSize:"3vmin", marginTop:"2vmin", flexShrink:0, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>{title || "Sin canción"}</div>
        <div style={{ fontSize:"2.2vmin", opacity:0.6 }}>{artist}</div>
        <div style={{ height:5, borderRadius:9, background:"rgba(255,255,255,.2)", marginTop:"2vmin" }}><div ref={bar} style={{ height:"100%", borderRadius:9, background:hi }} /></div>
        <div ref={time} style={{ fontSize:"1.8vmin", opacity:0.6, marginTop:6 }} />
        {controls && <div style={{ marginTop:"2vmin" }}><Controls {...{ playing, onPrev, onToggle, onNext }} size={44} /></div>}
      </div>
      <div ref={list} style={{ position:"relative", minHeight:0, flex:1, overflow:"hidden", maskImage:"linear-gradient(transparent, #000 18%, #000 82%, transparent)", WebkitMaskImage:"linear-gradient(transparent, #000 18%, #000 82%, transparent)", padding:"25vh 0" }}>
        {!lines.length && <div style={{ opacity:0.5, fontSize:"3vmin" }}>{loading ? "Buscando letra..." : "No se encontró letra"}</div>}
        {lines.map((l, i) => (
          <p key={i} ref={i === line ? active : null} style={{ margin:"0 0 3vmin", fontWeight:800, fontSize:"4.6vmin", lineHeight:1.2, opacity:i === line ? 1 : 0.3, filter:i === line ? "none" : `blur(${Math.min(3, Math.abs(i - line) * 0.8)}px)`, transform:`scale(${i === line ? 1 : 0.92})`, transformOrigin:"left", transition:"all .45s cubic-bezier(.2,1.3,.4,1)" }}>{l.text}</p>
        ))}
      </div>
    </div>
  );
}

export default function Stage({ lines, mediaRef, title, artist, cover, loading, playing, onClose, onPrev, onToggle, onNext, onView, view = "anim", theme = "wave", hue, analyserRef, offset = 0, synced = true, wallpaper = false }) {
  const [pos, setPos] = useState({ line: -1, word: 0 });
  const rootRef = useRef();

  const pace = useMemo(() => songPace(lines), [lines]);

  useEffect(() => {
    let id;
    const tick = () => {
      const t = (mediaRef.current?.currentTime || 0) + offset;
      let line = -1;
      for (let i = 0; i < lines.length; i++) if (t >= lines[i].time) line = i;
      let word = 0;
      if (line >= 0) {
        const starts = wordStarts(lines[line], lines[line + 1]?.time, pace);
        // 0.1 s de adelanto: lo que tarda la animación en hacerse legible
        for (let i = 0; i < starts.length; i++) if (t + 0.1 >= starts[i]) word = i;
      }
      setPos(p => (p.line === line && p.word === word ? p : { line, word }));
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [mediaRef, lines, offset, pace]);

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

  const set = theme === "cover" && hue ? coverPalettes(hue) : PALETTES[theme] || PALETTES.wave;
  const [a, b, dark, ink, hi] = set[Math.floor(Math.max(0, pos.line) / 4) % set.length];
  const style = STYLES[Math.max(0, pos.line) % STYLES.length];
  const words = lines[pos.line]?.text.split(/\s+/) || [];
  const run = playing ? "running" : "paused";

  return (
    <div ref={rootRef} onDoubleClick={wallpaper ? undefined : onClose} style={{ position:"fixed", inset:0, zIndex:200, overflow:"hidden", background:dark, transition:"background 1.2s", fontFamily:"'Syne',sans-serif" }}>
      <style>{`
        @keyframes stDrift{0%{transform:translate(-12%,-8%) rotate(0) scale(1)}50%{transform:translate(14%,10%) rotate(180deg) scale(1.3)}100%{transform:translate(-12%,-8%) rotate(360deg) scale(1)}}
        @keyframes stDrop{from{opacity:0;transform:translateY(-.7em) rotateX(-90deg);filter:blur(8px)}to{opacity:1;transform:none;filter:blur(0)}}
        @keyframes stSpin{from{opacity:0;transform:translateY(.6em) rotateY(110deg) scale(1.8)}to{opacity:1;transform:none}}
        @keyframes stZoom{from{opacity:0;transform:translateZ(-600px) rotateX(35deg)}to{opacity:1;transform:none}}
        @keyframes stFly{from{opacity:0;transform:translate3d(60vw,0,300px) rotateY(-70deg)}to{transform:none}}
        @keyframes stRise{from{translate:0 2em;scale:1.8}to{translate:0 0;scale:1}}
        @keyframes stWipe{from{translate:-60% 0}to{translate:0 0}}
        @keyframes stSway{0%,100%{transform:rotateY(-18deg) rotateX(8deg)}50%{transform:rotateY(18deg) rotateX(-6deg)}}
        @keyframes stOrbit{from{transform:rotateX(58deg) rotateZ(0)}to{transform:rotateX(58deg) rotateZ(360deg)}}
        @keyframes stCard{from{opacity:0;transform:perspective(900px) rotateX(25deg) translateY(12vh)}to{opacity:1;transform:none}}
      `}</style>
      {[a, b, a].map((c, i) => (
        <div key={i} style={{ position:"absolute", width:"70vmax", height:"60vmax", left:["-15%","45%","15%"][i], top:["-20%","30%","45%"][i], borderRadius:"42% 58% 63% 37%", background:c, opacity:0.7, filter:"blur(70px)", transition:"background 1.2s", animation:`stDrift ${14 + i * 6}s linear infinite ${i === 1 ? "reverse" : ""}`, animationPlayState:run }} />
      ))}
      {view === "card" ? (
        <Card {...{ lines, title, artist, cover, loading, playing, mediaRef, onPrev, onToggle, onNext, hi }} line={pos.line} controls={!wallpaper} />
      ) : view === "space" ? (
        <Space {...{ words, title, playing, analyserRef, theme, hue }} word={pos.word} line={pos.line} />
      ) : words.length ? (
        <Kinetic key={pos.line} {...{ style, words, ink, hi }} word={pos.word} line={pos.line} />
      ) : (
        <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", color:ink, textAlign:"center" }}>
          {cover && <img src={cover} alt="" style={{ width:"32vmin", height:"32vmin", objectFit:"cover", borderRadius:24, marginBottom:"4vmin", animation:"stCard .8s both" }} />}
          <div style={{ fontSize:"6vmin", fontWeight:800 }}><Letters key={title} text={title || "Sin canción"} /></div>
          <div style={{ fontSize:"2.4vmin", opacity:0.6, marginTop:12 }}>{loading ? "Buscando letra..." : artist}</div>
        </div>
      )}
      {!wallpaper && (
        <div style={{ position:"absolute", bottom:14, width:"100%", display:"flex", justifyContent:"center", alignItems:"center", gap:14, color:"rgba(255,255,255,.45)", fontSize:"0.72rem" }}>
          <button onClick={onView} style={{ background:"rgba(0,0,0,.35)", border:"1px solid rgba(255,255,255,.25)", color:"#fff", borderRadius:8, padding:"5px 12px", cursor:"pointer" }}>{view === "anim" ? "Ver tarjeta (T)" : view === "card" ? "Ver astronauta (T)" : "Ver animada (T)"}</button>
          <span>Esc para salir · [ ] sincronía</span>
        </div>
      )}
    </div>
  );
}
