import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import Stage from "./Stage.jsx";
import { useCoverHue, coverTheme } from "./colors.js";
import SyncEditor from "./SyncEditor.jsx";

/* ─── Utils ─── */
const fmt = (t) => {
  if (!t || isNaN(t)) return "0:00";
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
};
const stamp = (m, s, f) => +m * 60 + +s + (f ? +f / 10 ** f.length : 0);
const parseLRC = (text) => {
  const re = /\[(\d+):(\d+)(?:[.:](\d+))?\]/g;
  const tag = /<(\d+):(\d+)(?:[.:](\d+))?>/g;
  const shift = -(+(text.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] || 0)) / 1000;
  const out = [];
  for (const line of text.split("\n")) {
    const matches = [...line.matchAll(re)];
    const raw = line.replace(re, "").trim();
    const lyric = raw.replace(tag, "").replace(/\s+/g, " ").trim();
    if (!matches.length || !lyric) continue;
    // parts: [antes, min, seg, frac, texto, min, seg, frac, texto, ...]
    const parts = raw.split(tag);
    let words = [];
    for (let i = 1; i < parts.length; i += 4)
      for (const _ of parts[i + 3].trim().split(/\s+/).filter(Boolean))
        words.push(stamp(parts[i], parts[i + 1], parts[i + 2]) + shift);
    if (words.length !== lyric.split(" ").length) words = null;
    for (const m of matches)
      out.push({ time: stamp(m[1], m[2], m[3]) + shift, text: lyric, words: matches.length === 1 ? words : null });
  }
  return out.sort((a, b) => a.time - b.time);
};
// Elige la versión cuya duración se parece más a la del archivo
const fetchLyrics = async (query, duration) => {
  try {
    const clean = query.replace(/^\d+[\s._-]+/, "").replace(/[_]/g, " ").trim();
    const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(clean)}`);
    if (!res.ok) return null;
    const data = await res.json();
    const diff = (d) => (duration && d.duration ? Math.abs(d.duration - duration) : 1e6);
    const synced = data.filter(d => d.syncedLyrics).sort((a, b) => diff(a) - diff(b))
      .slice(0, 8).map(d => ({ id:d.id, lines:parseLRC(d.syncedLyrics), synced:true }));
    if (synced.length) return synced;
    const step = (n) => (duration ? duration / (n + 1) : 3);
    return data.filter(d => d.plainLyrics).slice(0, 8).map(d => {
      const texts = d.plainLyrics.split("\n").filter(t => t.trim());
      return { id:d.id, synced:false, lines:texts.map((text, i) => ({ time:(i + 1) * step(texts.length), text:text.trim() })) };
    });
  } catch { return null; }
};
// Duración del archivo (espera a que cargue, máximo 4 s)
const waitDuration = (el) => new Promise(resolve => {
  if (isFinite(el.duration)) return resolve(el.duration);
  const done = () => { clearTimeout(timer); el.removeEventListener("loadedmetadata", done); resolve(isFinite(el.duration) ? el.duration : 0); };
  const timer = setTimeout(done, 4000);
  el.addEventListener("loadedmetadata", done);
});
// Codifica cada parte de la ruta para que #, ? o % no rompan la URL
const toFileURL = (p) => {
  const unix = p.replace(/\\/g, "/");
  const unc = unix.startsWith("//");
  const parts = unix.replace(/^\/+/, "").split("/")
    .map((s, i) => (i === 0 && /^[a-z]:$/i.test(s) ? s : encodeURIComponent(s)));
  return (unc ? "file://" : "file:///") + parts.join("/");
};
let nextId = 0;
const EQ_BANDS = [60, 230, 910, 3600, 14000];
const EQ_PRESETS = { Plano:[0,0,0,0,0], Graves:[7,4,0,0,0], Voz:[-2,0,4,3,0], Agudos:[0,0,0,4,6], Rock:[5,2,-2,2,4] };
const EQ_KEY = "wave_eq";
const load = (key) => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };
// Guarda algo por canción (para usarlo sin internet); conserva las 150 más recientes
const remember = (key, name, value) => {
  const all = load(key);
  delete all[name]; all[name] = value;
  const names = Object.keys(all);
  for (const old of names.slice(0, Math.max(0, names.length - 150))) delete all[old];
  try { localStorage.setItem(key, JSON.stringify(all)); } catch {}
};
const textOf = (lines) => lines.map(l => l.text).join("|");
const loadSyncs = () => { try { return JSON.parse(localStorage.getItem("wave_sync")) || {}; } catch { return {}; } };
const loadEQ = () => {
  try {
    const v = JSON.parse(localStorage.getItem(EQ_KEY));
    if (Array.isArray(v) && v.length === EQ_BANDS.length) return v.map(Number);
  } catch {}
  return EQ_PRESETS.Plano;
};
const isElectron = typeof window !== "undefined" && !!window.electronAPI;
const videoExts = ["mp4","mkv","avi","mov","webm"];
const FOLDER_KEY = "wave_last_folder";
const THEME_KEY  = "wave_theme";

/* ─── Themes ─── */
const THEMES = {
  wave: {
    name: "Wave", icon: "◈",
    bg: ["#0a0a0f","#0a0f0a","#0f0a0a","#0a0d12","#0e0a10","#0f0e08"],
    aurora: [["#3b1f6e","#1a3a5c","#1a4a3a"],["#1a4a3a","#2d1f5e","#1a2a4a"],["#4a1a2a","#1a3a5c","#2d1f5e"],["#1a2a4a","#1a4a2a","#3b1f6e"],["#2d1a4e","#1a4a3a","#4a2a1a"],["#1a3a1a","#3b2a1a","#1a2a5c"]],
    accent: "#ffffff", vizColor: (v) => `rgba(255,255,255,${0.08 + v * 0.7})`,
  },
  cyber: {
    name: "Cyberpunk", icon: "⬡",
    bg: ["#000000","#000000","#000000","#000000","#000000","#000000"],
    aurora: [["#ff00aa","#00ffff","#7700ff"],["#00ffff","#ff00aa","#7700ff"],["#7700ff","#00ffff","#ff00aa"],["#ff00aa","#7700ff","#00ffff"],["#00ffff","#7700ff","#ff00aa"],["#7700ff","#ff00aa","#00ffff"]],
    accent: "#ff00cc", vizColor: (v) => `rgba(${v > 0.5 ? "0,255,255" : "255,0,204"},${0.08 + v * 0.85})`,
  },
  amber: {
    name: "Retro Amber", icon: "◉",
    bg: ["#100c06","#100c06","#100c06","#100c06","#100c06","#100c06"],
    aurora: [["#3a1a00","#2a1500","#1a0a00"],["#2a1500","#3a1a00","#1a0a00"],["#1a0a00","#3a1a00","#2a1500"],["#3a1a00","#1a0a00","#2a1500"],["#2a1500","#1a0a00","#3a1a00"],["#1a0a00","#2a1500","#3a1a00"]],
    accent: "#e8820a", vizColor: (v) => `rgba(232,130,10,${0.08 + v * 0.85})`,
  },
  nordic: {
    name: "Nordic", icon: "◇",
    bg: ["#0f1318","#0f1318","#0f1318","#0f1318","#0f1318","#0f1318"],
    aurora: [["#0d2818","#102030","#0a1f28"],["#102030","#0d2818","#0a1f28"],["#0a1f28","#0d2818","#102030"],["#0d2818","#0a1f28","#102030"],["#102030","#0a1f28","#0d2818"],["#0a1f28","#102030","#0d2818"]],
    accent: "#5ec994", vizColor: (v) => `rgba(94,201,148,${0.08 + v * 0.85})`,
  },
  stealth: {
    name: "Stealth", icon: "▪",
    bg: ["#000000","#000000","#000000","#000000","#000000","#000000"],
    aurora: [["#111111","#0a0a0a","#080808"],["#0a0a0a","#111111","#080808"],["#080808","#111111","#0a0a0a"],["#111111","#080808","#0a0a0a"],["#0a0a0a","#080808","#111111"],["#080808","#0a0a0a","#111111"]],
    accent: "#ffffff", vizColor: (v) => `rgba(255,255,255,${0.04 + v * 0.5})`,
  },
};

/* ─── Icons ─── */
const IconPrev = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
    <rect x="3" y="3" width="2.5" height="14" rx="1.2"/>
    <path d="M16.5 4.2L7.5 10l9 5.8V4.2z"/>
  </svg>
);
const IconNext = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
    <rect x="14.5" y="3" width="2.5" height="14" rx="1.2"/>
    <path d="M3.5 4.2L12.5 10l-9 5.8V4.2z"/>
  </svg>
);
const IconPlay = ({ color }) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill={color}>
    <path d="M5.5 3.8L17 10 5.5 16.2V3.8z"/>
  </svg>
);
const IconPause = ({ color }) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill={color}>
    <rect x="4" y="3" width="4" height="14" rx="1.5"/>
    <rect x="12" y="3" width="4" height="14" rx="1.5"/>
  </svg>
);

/* ─── Visualizer ─── */
function Viz({ playing, analyserRef, theme }) {
  const cvRef = useRef();
  const rafRef = useRef();
  useEffect(() => {
    const cv = cvRef.current;
    const ctx = cv.getContext("2d");
    const W = cv.width, H = cv.height;
    const particles = [];
    const spawnParticle = (x, strength) => {
      particles.push({ x, y: H, vx: (Math.random()-0.5)*1.5, vy: -(1+strength*4), size: 1+strength*2.5, alpha: 0.5+strength*0.4, life: 1 });
    };
    const draw = () => {
      rafRef.current = requestAnimationFrame(draw);
      ctx.clearRect(0, 0, W, H);
      const anl = analyserRef?.current;
      let fd = null;
      if (anl && playing) {
        try { fd = new Uint8Array(anl.frequencyBinCount); anl.getByteFrequencyData(fd); } catch {}
      }
      const halfW = W/2, barCount = 48;
      for (let i = 0; i < barCount; i++) {
        const v = fd ? (fd[Math.floor(i*fd.length/barCount/2)]/255) : (playing ? 0.08+Math.random()*0.12 : 0.03);
        const bh = v*H*0.85, bw = (halfW/barCount)-1.5;
        ctx.fillStyle = theme.vizColor(v);
        const xr = halfW + i*(bw+1.5);
        ctx.beginPath(); ctx.roundRect(xr, H-bh, bw, bh, 2); ctx.fill();
        const xl = halfW - (i+1)*(bw+1.5);
        ctx.beginPath(); ctx.roundRect(xl, H-bh, bw, bh, 2); ctx.fill();
        if (playing && i<4 && v>0.6 && Math.random()<0.25)
          spawnParticle(halfW+(Math.random()-0.5)*halfW*0.5, v);
      }
      for (let i = particles.length-1; i>=0; i--) {
        const p = particles[i];
        p.x+=p.vx; p.y+=p.vy; p.vy+=0.04; p.life-=0.02;
        if (p.life<=0) { particles.splice(i,1); continue; }
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size*p.life, 0, Math.PI*2);
        ctx.fillStyle = theme.vizColor(p.alpha*p.life); ctx.fill();
      }
    };
    draw();
    return () => cancelAnimationFrame(rafRef.current);
  }, [playing, analyserRef, theme]);
  return <canvas ref={cvRef} width={900} height={80} style={{ width:"100%", height:80, display:"block" }} />;
}

/* ─── Lyrics ─── */
function LyricsOverlay({ lines, mediaRef, loading, accent, offset }) {
  const [idx, setIdx] = useState(-1);
  const wrapRef = useRef();
  const activeRef = useRef();
  useEffect(() => {
    let id;
    const tick = () => {
      const ct = (mediaRef.current?.currentTime || 0) + offset + 0.2;
      let found = -1;
      for (let i = 0; i < lines.length; i++) if (ct >= lines[i].time) found = i;
      setIdx(found); // React no redibuja si el valor no cambió
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [mediaRef, lines, offset]);
  useEffect(() => { activeRef.current?.scrollIntoView({ behavior:"smooth", block:"center" }); }, [idx]);
  return (
    <div ref={wrapRef} style={{ height:"100%", overflowY:"auto", padding:"20px 32px", scrollbarWidth:"none", maskImage:"linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%)", WebkitMaskImage:"linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%)" }}>
      {loading && <div style={{ textAlign:"center", paddingTop:60, color:"rgba(255,255,255,0.4)", fontFamily:"'Syne',sans-serif", fontSize:"0.85rem" }}>Buscando letra...</div>}
      {lines.map((l, i) => {
        const on = i===idx, dist = Math.abs(i-idx);
        return (
          <p key={i} ref={on ? activeRef : null} style={{ margin:"0 0 20px", textAlign:"center", fontFamily:"'Syne',sans-serif", fontSize: on?"clamp(1.1rem,3vw,1.4rem)":"clamp(0.85rem,2.5vw,1rem)", fontWeight: on?700:400, color: on ? accent : "#fff", opacity: on?1:Math.max(0.12,0.5-dist*0.1), filter:`blur(${on?0:Math.min(dist*1.2,4)}px)`, transition:"all 0.15s ease", transform: on?"scale(1.04)":"scale(1)", lineHeight:1.45, textShadow: on?`0 0 20px ${accent}88`:"none" }}>{l.text}</p>
        );
      })}
      {!loading && lines.length===0 && (
        <div style={{ textAlign:"center", paddingTop:60, color:"rgba(255,255,255,0.25)", fontFamily:"'Syne',sans-serif" }}>
          <div style={{ fontSize:36, marginBottom:12 }}>♩</div>
          <p style={{ fontSize:"0.85rem" }}>No se encontró letra</p>
        </div>
      )}
    </div>
  );
}

/* ─── Welcome Modal ─── */
function WelcomeModal({ onOpenFolder, onSkip, accent }) {
  return (
    <div style={{ position:"fixed", inset:0, zIndex:100, display:"flex", alignItems:"center", justifyContent:"center", background:"rgba(0,0,0,0.75)", backdropFilter:"blur(14px)" }}>
      <div style={{ background:"rgba(14,14,20,0.97)", border:"1px solid rgba(255,255,255,0.09)", borderRadius:20, padding:"40px 44px", textAlign:"center", maxWidth:380, boxShadow:"0 40px 80px rgba(0,0,0,0.6)" }}>
        <div style={{ fontSize:"2.4rem", marginBottom:16 }}>♫</div>
        <h2 style={{ fontFamily:"'Syne',sans-serif", fontWeight:800, fontSize:"1.25rem", color:"#fff", marginBottom:10 }}>Bienvenido a Wave</h2>
        <p style={{ fontFamily:"'Syne',sans-serif", fontSize:"0.82rem", color:"rgba(255,255,255,0.4)", marginBottom:28, lineHeight:1.6 }}>¿Cargar una carpeta con tu música?</p>
        <div style={{ display:"flex", gap:10, justifyContent:"center" }}>
          <button onClick={onOpenFolder} style={{ background:accent, border:"none", borderRadius:10, padding:"11px 24px", fontFamily:"'Syne',sans-serif", fontWeight:700, fontSize:"0.8rem", cursor:"pointer", color: accent==="#ffffff"?"#111":"#000", transition:"opacity 0.15s" }}
            onMouseEnter={e=>e.currentTarget.style.opacity="0.85"} onMouseLeave={e=>e.currentTarget.style.opacity="1"}
          >Abrir carpeta</button>
          <button onClick={onSkip} style={{ background:"none", border:"1px solid rgba(255,255,255,0.14)", borderRadius:10, padding:"11px 24px", fontFamily:"'Syne',sans-serif", fontWeight:600, fontSize:"0.8rem", color:"rgba(255,255,255,0.45)", cursor:"pointer", transition:"border-color 0.2s,color 0.2s" }}
            onMouseEnter={e=>{e.currentTarget.style.borderColor="rgba(255,255,255,0.4)";e.currentTarget.style.color="#fff";}} onMouseLeave={e=>{e.currentTarget.style.borderColor="rgba(255,255,255,0.14)";e.currentTarget.style.color="rgba(255,255,255,0.45)";}}
          >Más tarde</button>
        </div>
      </div>
    </div>
  );
}

/* ─── Progress (escribe directo al DOM, sin redibujar la app) ─── */
function Progress({ mediaRef, trackName, accent }) {
  const barRef = useRef();
  const timeRef = useRef();
  useEffect(() => {
    let id;
    const tick = () => {
      const el = mediaRef.current;
      const d = el && isFinite(el.duration) ? el.duration : 0;
      const t = d ? el.currentTime : 0;
      if (!barRef.current) return;
      barRef.current.style.width = `${d ? (t / d) * 100 : 0}%`;
      const label = `${fmt(t)} / ${fmt(d)}`;
      if (timeRef.current.textContent !== label) timeRef.current.textContent = label;
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [mediaRef]);
  const seek = (e) => {
    const el = mediaRef.current;
    if (!el || !isFinite(el.duration)) return;
    const r = e.currentTarget.getBoundingClientRect();
    el.currentTime = Math.max(0, Math.min((e.clientX - r.left) / r.width, 1)) * el.duration;
  };
  return (
    <>
      <div style={{ display:"flex", justifyContent:"flex-end", marginBottom:6 }}>
        <span ref={timeRef} style={{ fontFamily:"'Azeret Mono',monospace", fontSize:"0.66rem", color:"rgba(255,255,255,0.25)" }}>0:00 / 0:00</span>
      </div>
      <div className="progress-track" onClick={seek} style={{ marginBottom:15 }} title={trackName}>
        <div ref={barRef} style={{ height:"100%", background:accent, borderRadius:99, width:0, position:"relative" }}>
          <div className="pdot" style={{ position:"absolute", right:-5, top:"50%", transform:"translateY(-50%)", width:0, height:0, borderRadius:"50%", background:accent, transition:"width 0.2s,height 0.2s", boxShadow:`0 0 8px ${accent}99` }} />
        </div>
      </div>
    </>
  );
}

/* ─── App ─── */
export default function App() {
  const [playlist, setPlaylist]   = useState([]);
  const [idx, setIdx]             = useState(0);
  const [playing, setPlaying]     = useState(false);
  const [vol, setVol]             = useState(() => load("wave_session").vol ?? 0.85);
  const [tab, setTab]             = useState("lyrics");
  const [lyrics, setLyrics]       = useState([]);
  const [lyricsLoading, setLL]    = useState(false);
  const [sidebarOpen, setSidebar] = useState(true);
  const [videoLyrics, setVL]      = useState(false);
  const [themeKey, setThemeKey]   = useState(() => localStorage.getItem(THEME_KEY) || "wave");
  const [showWelcome, setWelcome] = useState(() => isElectron && !localStorage.getItem(FOLDER_KEY));

  const [shuffle, setShuffle]     = useState(() => !!load("wave_session").shuffle);
  const [repeat, setRepeat]       = useState(() => load("wave_session").repeat || "off"); // off | all | one
  const [query, setQuery]         = useState("");
  const [meta, setMeta]           = useState({});
  const [eq, setEq]               = useState(loadEQ);
  const [eqOpen, setEqOpen]       = useState(false);

  const [stage, setStage]         = useState(false);
  const [synced, setSynced]       = useState(true);
  const [offsets, setOffsets]     = useState(() => { try { return JSON.parse(localStorage.getItem("wave_offsets")) || {}; } catch { return {}; } });
  const [desktop, setDesktop]     = useState(false);
  const [view, setView]           = useState(() => localStorage.getItem("wave_view") || "anim");
  const [syncing, setSyncing]     = useState(false);
  const [resync, setResync]       = useState(0);
  const [mini, setMini]           = useState(false);
  const [versions, setVersions]   = useState({ list:[], at:0 });
  const [aiOn, setAiOn]           = useState(() => localStorage.getItem("wave_ai_on3") === "1");
  const [ai, setAi]               = useState({ source:null, lines:null, status:"" }); // source: la letra a la que pertenece
  const resumeRef   = useRef(0);
  const sessionRef  = useRef(load("wave_session"));
  const filtersRef  = useRef();
  const eqRef       = useRef(eq);
  const historyRef  = useRef([]);   // canciones ya sonadas (modo aleatorio)
  const lyricsReq   = useRef(0);    // descarta respuestas de canciones anteriores
  const actionsRef  = useRef({});
  const audioRef    = useRef();
  const videoRef    = useRef();
  const analyserRef = useRef();
  const actxRef     = useRef();
  const fileIn      = useRef();
  const lrcIn       = useRef();
  const footerRef   = useRef();
  const playingRef  = useRef(false);

  const track    = playlist[idx] || null;
  const isVideo  = track?.type === "video";
  const mediaRef = isVideo ? videoRef : audioRef;
  const info     = (track && meta[track.id]) || {};
  const title    = info.title || track?.name;
  // Letra en pantalla: la de la IA si salió bien; si no, la de siempre
  const aiLines  = aiOn && ai.source === lyrics ? ai.lines : null;
  const shown    = aiLines || lyrics;
  const offsetKey = aiLines ? "ai:" + track?.name : track?.name;
  const offset   = offsets[offsetKey] || 0; // + adelanta la letra
  const hue      = useCoverHue(info.cover);
  const fromCover = useMemo(() => hue && coverTheme(hue), [hue]); // estable para el visualizador
  const theme    = themeKey === "cover" ? fromCover || THEMES.wave : THEMES[themeKey] || THEMES.wave;

  useEffect(() => { playingRef.current = playing; }, [playing]);
  useEffect(() => { localStorage.setItem(THEME_KEY, themeKey); }, [themeKey]);

  // ─── Web Audio ───
  // AudioContext + Analyser created once, reused forever.
  // Each media element gets its source node created once (_waveSrc).
  // On track change we just swap which source feeds the analyser.
  const getCtx = useCallback(() => {
    if (!actxRef.current)
      actxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    return actxRef.current;
  }, []);

  const getAnalyser = useCallback(() => {
    if (!analyserRef.current) {
      const ctx = getCtx();
      analyserRef.current = ctx.createAnalyser();
      analyserRef.current.fftSize = 256;
      // filtros del ecualizador -> analizador -> salida
      filtersRef.current = EQ_BANDS.map((freq, i) => {
        const f = ctx.createBiquadFilter();
        f.type = i === 0 ? "lowshelf" : i === EQ_BANDS.length - 1 ? "highshelf" : "peaking";
        f.frequency.value = freq;
        f.gain.value = eqRef.current[i];
        return f;
      });
      filtersRef.current.reduce((a, b) => (a.connect(b), b)).connect(analyserRef.current);
      analyserRef.current.connect(ctx.destination);
    }
    return analyserRef.current;
  }, [getCtx]);

  const connectElement = useCallback((el) => {
    if (!el) return;
    const ctx = getCtx();
    getAnalyser();
    const input = filtersRef.current[0];
    // Resume context — this is a user-gesture context so it should work
    if (ctx.state === "suspended") ctx.resume();
    // Create source node once per element
    if (!el._waveSrc) {
      try { el._waveSrc = ctx.createMediaElementSource(el); }
      catch(e) { return; }
    }
    // Swap source: disconnect old, connect new
    if (window._waveLastSrc && window._waveLastSrc !== el._waveSrc) {
      try { window._waveLastSrc.disconnect(input); } catch {}
    }
    if (window._waveLastSrc !== el._waveSrc) {
      try { el._waveSrc.connect(input); } catch {}
      window._waveLastSrc = el._waveSrc;
    }
  }, [getCtx, getAnalyser]);

  // Core play function — always connects then plays
  const playEl = useCallback(async (el) => {
    if (!el) return;
    connectElement(el);
    const ctx = getCtx();
    if (ctx.state === "suspended") await ctx.resume();
    try { await el.play(); } catch(e) { console.warn("play failed:", e); }
  }, [connectElement, getCtx]);

  // Load saved folder
  useEffect(() => {
    if (!isElectron) return;
    const saved = localStorage.getItem(FOLDER_KEY);
    if (saved) window.electronAPI.openFolderPath(saved).then(paths => {
      if (!paths?.length) return;
      const { path, time } = sessionRef.current;
      const at = paths.indexOf(path);
      if (at >= 0) resumeRef.current = time || 0;
      setIdx(Math.max(0, at)); setPlaylist(pathsToTracks(paths));
    }).catch(()=>{});
  }, []);

  // Load track — solo cuando cambia la canción
  useEffect(() => {
    if (!track) return;
    const ael = audioRef.current, vel = videoRef.current;
    const el = isVideo ? vel : ael, other = isVideo ? ael : vel;
    other.pause(); other.removeAttribute("src"); other.load();
    el.src = track.url; el.volume = vol; el.load();
    const resume = resumeRef.current;
    if (resume) el.addEventListener("loadedmetadata", () => {
      if (el.src && resume < el.duration - 3) el.currentTime = resume;
      resumeRef.current = 0;
    }, { once:true });
    if (playingRef.current) playEl(el);
  }, [track?.id]);

  // Etiquetas y letra
  useEffect(() => {
    const req = ++lyricsReq.current;
    setLyrics([]); setSyncing(false); setVersions({ list:[], at:0 });
    if (!track) { setLL(false); return; }
    setLL(true);
    (async () => {
      let data = meta[track.id];
      if (!data && track.path) {
        data = await window.electronAPI.readMetadata(track.path).catch(() => null);
        if (data) setMeta(m => ({ ...m, [track.id]: data }));
      }
      // Sin carátula en el archivo: se busca en internet sin frenar la letra
      if (!data?.cover && track.path) {
        const name = data?.title && data?.artist ? `${data.artist} ${data.title}` : track.name;
        window.electronAPI.findCover(name).then(cover => {
          if (cover) setMeta(m => ({ ...m, [track.id]: { ...m[track.id], cover } }));
        }).catch(() => {});
      }
      if (req !== lyricsReq.current) return;
      const own = loadSyncs()[track.name];
      if (own) { setLyrics(own); setSynced(true); setLL(false); return; }
      const q = data?.title && data?.artist ? `${data.artist} ${data.title}` : track.name;
      const list = (await fetchLyrics(q, await waitDuration(mediaRef.current))) || [];
      if (req !== lyricsReq.current) return;
      const at = Math.max(0, list.findIndex(v => v.id === load("wave_choice")[track.name]));
      // Sin internet se usa la letra guardada la última vez
      if (list[at]) remember("wave_lyrics", track.name, list[at]);
      const found = list[at] || load("wave_lyrics")[track.name];
      setVersions({ list, at });
      setLyrics(found?.lines || []); setSynced(found?.synced ?? true); setLL(false);
    })();
  }, [track?.id, resync]);

  // Sincronía con IA: se analiza una vez por canción y se guarda
  useEffect(() => {
    if (!aiOn || !track || !lyrics.length || loadSyncs()[track.name]) return;
    const show = (lines, status) => setAi({ source:lyrics, lines, status });
    const saved = load("wave_ai")[track.name];
    if (saved?.text === textOf(lyrics)) { show(saved.lines, "Sincronizada con IA"); return; }
    if (!track.path || !window.electronAPI?.aiRun) return;
    let cancelled = false;
    const off = window.electronAPI.onAiStatus(text => { if (!cancelled) show(null, text); });
    show(null, "Preparando la IA...");
    (async () => {
      const result = await window.electronAPI.aiRun({ path:track.path, lines:lyrics, synced }).catch(e => ({ error:String(e) }));
      if (cancelled || result.cancelled) return;
      if (result.error) {
        console.warn("Sincronía con IA:", result.error);
        show(null, navigator.onLine ? `La IA falló, sincronía normal. Motivo: ${result.error.slice(0, 160)}` : "Sin internet: sincronía normal");
        return;
      }
      if (!result.lines) { show(null, "La IA no entendió bien esta canción: sincronía normal"); return; }
      remember("wave_ai", track.name, { text:textOf(lyrics), lines:result.lines });
      show(result.lines, "Sincronizada con IA");
    })();
    return () => { cancelled = true; off(); window.electronAPI.aiCancel(); };
  }, [aiOn, lyrics]);
  const toggleAi = () => {
    localStorage.setItem("wave_ai_on3", aiOn ? "0" : "1");
    setAi({ source:null, lines:null, status:"" });
    setAiOn(!aiOn);
  };

  useEffect(() => {
    eqRef.current = eq;
    filtersRef.current?.forEach((f, i) => { f.gain.value = eq[i]; });
    localStorage.setItem(EQ_KEY, JSON.stringify(eq));
  }, [eq]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = vol;
    if (videoRef.current) videoRef.current.volume = vol;
  }, [vol]);

  // Scroll = volume
  useEffect(() => {
    const el = footerRef.current; if (!el) return;
    const fn = e => { e.preventDefault(); setVol(v=>Math.max(0,Math.min(1,v-e.deltaY*0.001))); };
    el.addEventListener("wheel",fn,{passive:false}); return ()=>el.removeEventListener("wheel",fn);
  }, []);

  // Move video element into slot
  useEffect(() => {
    const vel = videoRef.current; if (!vel) return;
    const slot = document.getElementById("video-slot");
    if (slot && isVideo && tab==="video") {
      vel.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:1;pointer-events:none;z-index:1;";
      slot.prepend(vel);
    } else {
      vel.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;top:0;left:0;z-index:-1;pointer-events:none;";
      document.body.appendChild(vel);
    }
  }, [isVideo, tab]);

  const pathsToTracks = (paths) => paths.map(p=>({
    id: ++nextId,
    path: p,
    name: p.split(/[\\/]/).pop().replace(/\.[^/.]+$/,""),
    url: toFileURL(p),
    type: videoExts.includes(p.split(".").pop().toLowerCase()) ? "video" : "audio"
  }));

  const addFromInput = (files) => {
    const tracks = [...files].filter(f=>f.type.startsWith("audio/")||f.type.startsWith("video/"))
      .map(f=>({id:++nextId,name:f.name.replace(/\.[^/.]+$/,""),url:URL.createObjectURL(f),type:f.type.startsWith("video/")?"video":"audio"}));
    if (!tracks.length) return;
    setPlaylist(p=>[...p,...tracks]);
  };
  const addFromPaths = (paths) => {
    const tracks = pathsToTracks(paths); if(!tracks.length) return;
    setPlaylist(p=>[...p,...tracks]);
  };
  const openFiles = async () => {
    if (isElectron) { const p=await window.electronAPI.openFiles(); if(p?.length) addFromPaths(p); }
    else fileIn.current?.click();
  };
  const openFolder = async () => {
    if (isElectron) {
      const r=await window.electronAPI.openFolder();
      if(r?.paths?.length){if(r.folderPath)localStorage.setItem(FOLDER_KEY,r.folderPath);historyRef.current=[];setIdx(0);setPlaylist(pathsToTracks(r.paths));}
    } else fileIn.current?.click();
    setWelcome(false);
  };
  const loadLRC = (file) => { const fr=new FileReader(); fr.onload=e=>{lyricsReq.current++;setLyrics(parseLRC(e.target.result));setSynced(true);setLL(false);}; fr.readAsText(file); };

  const playAt = (i) => {
    setPlaying(true); playingRef.current = true;
    if (i === idx) { const el = mediaRef.current; el.currentTime = 0; playEl(el); }
    else setIdx(i);
  };

  const next = (auto = false) => {
    const n = playlist.length;
    if (!n) return;
    let target = idx + 1;
    if (shuffle && n > 1) {
      // recorre todas antes de repetir
      let pool = playlist.map((_, i) => i).filter(i => i !== idx && !historyRef.current.includes(playlist[i].id));
      if (!pool.length) {
        if (auto && repeat === "off") return setPlaying(false);
        historyRef.current = [];
        pool = playlist.map((_, i) => i).filter(i => i !== idx);
      }
      target = pool[Math.floor(Math.random() * pool.length)];
      historyRef.current.push(track.id);
    } else if (target >= n) {
      if (repeat === "all") target = 0;
      else { if (auto) setPlaying(false); return; }
    }
    playAt(target);
  };

  const prev = () => {
    const el = mediaRef.current;
    if (el && el.currentTime > 3) { el.currentTime = 0; return; }
    if (shuffle) {
      const id = historyRef.current.pop();
      const i = playlist.findIndex(t => t.id === id);
      if (i >= 0) return playAt(i);
    }
    if (idx > 0) playAt(idx - 1);
    else if (repeat === "all" && playlist.length) playAt(playlist.length - 1);
  };

  const handleEnded = () => (repeat === "one" ? playAt(idx) : next(true));

  const play = async () => {
    const el = mediaRef.current; if (!el || !track) return;
    await playEl(el); setPlaying(true);
  };
  const pause = () => { mediaRef.current?.pause(); setPlaying(false); };
  const togglePlay = () => (playing ? pause() : play());
  const skip = (s) => {
    const el = mediaRef.current;
    if (el && isFinite(el.duration)) el.currentTime = Math.max(0, Math.min(el.currentTime + s, el.duration));
  };
  const nudge = (d) => {
    if (!track) return;
    setOffsets(o => {
      const n = { ...o, [offsetKey]: Math.round(((o[offsetKey] || 0) + d) * 10) / 10 };
      localStorage.setItem("wave_offsets", JSON.stringify(n));
      return n;
    });
  };
  const zeroOffset = () => setOffsets(o => {
    const n = { ...o, [track.name]:0 };
    localStorage.setItem("wave_offsets", JSON.stringify(n));
    return n;
  });
  actionsRef.current = { play, pause, togglePlay, next, prev, skip, nudge };

  // ─── Sincronía propia ───
  const toggleView = () => setView(v => {
    const n = v === "anim" ? "card" : v === "card" ? "space" : "anim";
    localStorage.setItem("wave_view", n);
    return n;
  });
  actionsRef.current.toggleView = toggleView;
  const storeSync = (value) => {
    const all = loadSyncs();
    if (value) all[track.name] = value; else delete all[track.name];
    localStorage.setItem("wave_sync", JSON.stringify(all));
  };
  const saveSync = (lines) => {
    storeSync(lines); setLyrics(lines); setSynced(true); setSyncing(false);
    zeroOffset(); // los tiempos propios no necesitan ajuste
  };

  // Animación de entrada al volver desde la pestaña flotante
  useEffect(() => window.electronAPI?.onAppEnter?.(() => {
    document.body.style.background = "#050508";
    document.getElementById("root").animate([
      { transform:"translate(32%,32%) scale(.25) rotate(4deg)", opacity:0, filter:"blur(16px)" },
      { transform:"scale(1.04)", opacity:1, filter:"blur(0)", offset:0.72 },
      { transform:"none" },
    ], { duration:650, easing:"cubic-bezier(.2,.9,.3,1)" });
  }), []);

  // ─── Mini reproductor y barra de tareas ───
  useEffect(() => window.electronAPI?.onMiniVisible?.(setMini), []);
  useEffect(() => window.electronAPI?.onPlayerCommand?.(({ type, value }) => {
    const a = actionsRef.current;
    if (type === "prev") a.prev();
    else if (type === "next") a.next();
    else if (type === "toggle") a.togglePlay();
    else if (type === "seek") a.seekTo(value);
  }), []);
  useEffect(() => { window.electronAPI?.sendPlaying?.(playing); }, [playing]);
  actionsRef.current.seekTo = (ratio) => {
    const el = mediaRef.current;
    if (el && isFinite(el.duration)) el.currentTime = ratio * el.duration;
  };

  const nextVersion = () => {
    const at = (versions.at + 1) % versions.list.length;
    const v = versions.list[at];
    localStorage.setItem("wave_choice", JSON.stringify({ ...load("wave_choice"), [track.name]:v.id }));
    remember("wave_lyrics", track.name, v);
    setVersions({ ...versions, at }); setLyrics(v.lines); setSynced(v.synced);
    zeroOffset(); // el ajuste anterior era de otra versión
  };

  // ─── Recordar dónde te quedaste ───
  useEffect(() => {
    if (!track?.path) return;
    const save = () => {
      const t = resumeRef.current || mediaRef.current?.currentTime || 0;
      localStorage.setItem("wave_session", JSON.stringify({ path:track.path, time:t, vol, shuffle, repeat }));
    };
    save();
    const id = setInterval(save, 2000);
    window.addEventListener("beforeunload", save);
    return () => { clearInterval(id); window.removeEventListener("beforeunload", save); };
  }, [track?.id, vol, shuffle, repeat, isVideo]);

  // ─── Modo escritorio ───
  const toggleDesktop = async () => {
    if (desktop) { setDesktop(false); return window.electronAPI.stopWallpaper(); }
    const r = await window.electronAPI.startWallpaper();
    if (r.ok) setDesktop(true);
    else alert("No se pudo poner en el escritorio:\n" + r.error);
  };
  useEffect(() => window.electronAPI?.onWallpaperClosed?.(() => setDesktop(false)), []);
  useEffect(() => {
    if (!desktop && !mini) return;
    const el = () => mediaRef.current;
    const push = (extra) => window.electronAPI.sendState({
      time: el().currentTime, duration: el().duration || 0, at: Date.now(), playing: !el().paused, ...extra });
    const full = () => push({ lines: shown, title, artist: info.artist || "", cover: info.cover || null, loading: lyricsLoading, offset, synced: synced || !!aiLines, view, theme: themeKey, hue });
    full();
    // repite el estado completo cada cierto tiempo por si la ventana aún no escuchaba
    let n = 0;
    const id = setInterval(() => (++n % 8 ? push() : full()), 250);
    return () => clearInterval(id);
  }, [desktop, mini, playing, shown, title, info.cover, info.artist, lyricsLoading, offset, synced, isVideo, view, themeKey, hue]);

  // Atajos de teclado
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t.tagName === "INPUT" && t.type !== "range") return;
      if (e.altKey || e.metaKey) return;
      const a = actionsRef.current;
      if (e.code === "Space") { if (!e.repeat) a.togglePlay(); }
      else if (e.code === "ArrowRight") e.ctrlKey ? a.next() : a.skip(5);
      else if (e.code === "ArrowLeft") e.ctrlKey ? a.prev() : a.skip(-5);
      else if (e.code === "ArrowUp") setVol(v => Math.min(1, v + 0.05));
      else if (e.code === "ArrowDown") setVol(v => Math.max(0, v - 0.05));
      else if (e.code === "BracketRight") a.nudge(0.2);
      else if (e.code === "BracketLeft") a.nudge(-0.2);
      else if (e.code === "KeyT") a.toggleView();
      else if (e.code === "KeyF" && !e.ctrlKey) setStage(s => !s);
      else return;
      e.preventDefault();
      if (t.tagName === "BUTTON") t.blur(); // evita que espacio también "pulse" el botón
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Teclas multimedia y controles del sistema
  useEffect(() => {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const on = (k, fn) => { try { ms.setActionHandler(k, fn); } catch {} };
    on("play", () => actionsRef.current.play());
    on("pause", () => actionsRef.current.pause());
    on("previoustrack", () => actionsRef.current.prev());
    on("nexttrack", () => actionsRef.current.next());
  }, []);
  useEffect(() => {
    if (!navigator.mediaSession || !track) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title, artist: info.artist || "", album: info.album || "",
      artwork: info.cover ? [{ src: info.cover }] : [],
    });
  }, [track?.id, meta]);

  const q = query.trim().toLowerCase();
  const visible = playlist.map((t, i) => [t, i]).filter(([t]) =>
    !q || [t.name, meta[t.id]?.title, meta[t.id]?.artist].some(s => s?.toLowerCase().includes(q)));

  const bgColor = theme.bg[idx%6];
  const auroraC = theme.aurora[idx%6];
  const accent  = theme.accent;

  return (
    <div style={{ height:"100dvh", background:bgColor, display:"flex", flexDirection:"column", overflow:"hidden", position:"relative" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@400;500;600;700;800&family=Azeret+Mono:wght@300;400;500&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent;}
        ::-webkit-scrollbar{display:none;}
        button{cursor:pointer;font-family:'Syne',sans-serif;}
        input[type=range]{-webkit-appearance:none;appearance:none;background:rgba(255,255,255,0.1);height:3px;border-radius:99px;outline:none;cursor:pointer;}
        input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:13px;height:13px;border-radius:50%;background:#fff;cursor:pointer;}
        @keyframes aA{0%,100%{transform:translate(0,0) scale(1)}33%{transform:translate(60px,-40px) scale(1.1)}66%{transform:translate(-30px,50px) scale(0.95)}}
        @keyframes aB{0%,100%{transform:translate(0,0) scale(1)}33%{transform:translate(-70px,30px) scale(1.05)}66%{transform:translate(50px,-60px) scale(1.1)}}
        @keyframes aC{0%,100%{transform:translate(0,0) scale(1)}33%{transform:translate(40px,60px) scale(0.95)}66%{transform:translate(-60px,-30px) scale(1.1)}}
        @keyframes pulse{0%,100%{opacity:0.35}50%{opacity:1}}
        .shell{display:flex;flex:1;overflow:hidden;}
        .sidebar{width:248px;min-width:248px;display:flex;flex-direction:column;border-right:1px solid rgba(255,255,255,0.07);overflow-y:auto;transition:width 0.3s,min-width 0.3s,opacity 0.25s;}
        .sidebar.closed{width:0!important;min-width:0!important;opacity:0;pointer-events:none;overflow:hidden;}
        .main{flex:1;display:flex;flex-direction:column;min-width:0;}
        .btn-ghost{background:none;border:1px solid rgba(255,255,255,0.13);color:rgba(255,255,255,0.5);border-radius:6px;padding:6px 12px;font-size:0.68rem;font-weight:600;letter-spacing:0.1em;transition:border-color 0.2s,color 0.2s;}
        .btn-ghost:hover{border-color:rgba(255,255,255,0.45);color:#fff;}
        .pl-item{padding:9px 14px;cursor:pointer;display:flex;align-items:center;gap:10px;border-left:2px solid transparent;transition:background 0.15s,border-color 0.3s;}
        .pl-item:hover{background:rgba(255,255,255,0.03);}
        .pl-item.active{background:rgba(255,255,255,0.06);border-left-color:#fff;}
        .tab-btn{background:none;border:none;padding:11px 18px;font-size:0.68rem;font-weight:700;letter-spacing:0.15em;color:rgba(255,255,255,0.25);border-bottom:2px solid transparent;margin-bottom:-1px;transition:color 0.2s,border-color 0.2s;}
        .tab-btn.active{color:#fff;border-bottom-color:#fff;}
        .ctrl-btn{background:none;border:none;color:rgba(255,255,255,0.38);padding:8px;border-radius:8px;transition:color 0.15s,transform 0.1s;display:flex;align-items:center;justify-content:center;}
        .ctrl-btn:hover{color:#fff;}
        .ctrl-btn:active{transform:scale(0.88);}
        .play-btn{width:52px;height:52px;border-radius:50%;border:none;display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;transition:transform 0.12s,opacity 0.15s;}
        .play-btn:hover{opacity:0.85;}
        .play-btn:active{transform:scale(0.91);}
        .progress-track{height:4px;background:rgba(255,255,255,0.1);border-radius:99px;cursor:pointer;position:relative;transition:height 0.2s;}
        .progress-track:hover{height:7px;}
        .progress-track:hover .pdot{width:12px!important;height:12px!important;}
        .theme-btn{background:none;border:1px solid rgba(255,255,255,0.12);border-radius:8px;width:30px;height:30px;display:flex;align-items:center;justify-content:center;font-size:0.85rem;transition:border-color 0.2s,background 0.2s;color:rgba(255,255,255,0.5);}
        .theme-btn:hover{border-color:rgba(255,255,255,0.4);color:#fff;}
        .theme-btn.active{border-color:#fff;color:#fff;background:rgba(255,255,255,0.1);}
        .vbtn{background:rgba(0,0,0,0.55);border:1px solid rgba(255,255,255,0.18);color:#fff;border-radius:8px;padding:6px 14px;font-size:0.7rem;font-weight:600;letter-spacing:0.08em;backdrop-filter:blur(8px);transition:background 0.2s,border-color 0.2s;cursor:pointer;font-family:'Syne',sans-serif;}
        .vbtn:hover{background:rgba(255,255,255,0.15);}
        .vbtn.on{border-color:#fff;background:rgba(255,255,255,0.18);}
        @media(max-width:640px){
          .shell{flex-direction:column;}
          .sidebar{width:100%!important;min-width:unset!important;border-right:none;border-bottom:1px solid rgba(255,255,255,0.07);max-height:34dvh;opacity:1!important;pointer-events:all!important;}
          .sidebar.closed{max-height:0!important;opacity:0!important;}
        }
      `}</style>

      {/* Aurora */}
      <div style={{ position:"absolute", inset:0, overflow:"hidden", pointerEvents:"none", zIndex:0 }}>
        {auroraC.map((c,i)=>(
          <div key={i} style={{ position:"absolute", width:"55vw", height:"55vw", borderRadius:"50%", background:c, filter:"blur(90px)", opacity:0.22, top:["10%","50%","30%"][i], left:["10%","60%","35%"][i], animation:[`aA`,`aB`,`aC`][i]+` ${18+i*7}s ease-in-out infinite` }} />
        ))}
      </div>

      {stage && <Stage lines={shown} mediaRef={mediaRef} title={title} artist={info.artist} cover={info.cover} loading={lyricsLoading} playing={playing} offset={offset} synced={synced || !!aiLines} theme={themeKey} hue={hue} analyserRef={analyserRef} view={view} onView={toggleView} onPrev={prev} onToggle={togglePlay} onNext={()=>next()} onClose={()=>setStage(false)} />}
      {syncing && <SyncEditor lines={lyrics} mediaRef={mediaRef} onPlay={play} onSave={saveSync} onCancel={()=>setSyncing(false)} />}
      {showWelcome && <WelcomeModal onOpenFolder={openFolder} onSkip={()=>setWelcome(false)} accent={accent} />}

      <div style={{ position:"relative", zIndex:1, display:"flex", flexDirection:"column", height:"100%" }}>

        <audio ref={audioRef} onEnded={handleEnded} />
        <video ref={videoRef} onEnded={handleEnded}
          style={{ position:"fixed", width:1, height:1, opacity:0, top:0, left:0, pointerEvents:"none" }} />

        {!isElectron && <input ref={fileIn} type="file" accept="audio/*,video/*" multiple hidden onChange={e=>addFromInput(e.target.files)} />}
        <input ref={lrcIn} type="file" accept=".lrc" hidden onChange={e=>{if(e.target.files[0])loadLRC(e.target.files[0]);}} />

        {/* Header */}
        <header style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 16px", borderBottom:"1px solid rgba(255,255,255,0.06)", flexShrink:0, WebkitAppRegion:"drag", backdropFilter:"blur(12px)" }}>
          <div style={{ display:"flex", alignItems:"center", gap:8, WebkitAppRegion:"no-drag" }}>
            <button onClick={()=>setSidebar(o=>!o)} style={{ background:"none", border:"none", color:"rgba(255,255,255,0.38)", fontSize:"1rem", padding:"4px 6px", cursor:"pointer", borderRadius:6, transition:"color 0.2s" }}
              onMouseEnter={e=>e.currentTarget.style.color="#fff"} onMouseLeave={e=>e.currentTarget.style.color="rgba(255,255,255,0.38)"}
            >{sidebarOpen?"◧":"▣"}</button>
            <span style={{ fontFamily:"'Syne',sans-serif", fontWeight:800, fontSize:"0.72rem", letterSpacing:"0.22em", color:"rgba(255,255,255,0.35)", textTransform:"uppercase" }}>WAVE</span>
          </div>
          <div style={{ display:"flex", gap:5, WebkitAppRegion:"no-drag" }}>
            {Object.entries(THEMES).map(([k,t])=>(
              <button key={k} className={`theme-btn${themeKey===k?" active":""}`} onClick={()=>setThemeKey(k)} title={t.name}>{t.icon}</button>
            ))}
            <button className={`theme-btn${themeKey==="cover"?" active":""}`} onClick={()=>setThemeKey("cover")} title="Colores de la carátula">◐</button>
          </div>
          <div style={{ display:"flex", gap:6, WebkitAppRegion:"no-drag" }}>
            {isElectron && <button className="btn-ghost" onClick={openFolder}>📁</button>}
            <button className="btn-ghost" onClick={openFiles}>+ Música</button>
            <button className="btn-ghost" onClick={()=>lrcIn.current?.click()}>+ .lrc</button>
          </div>
        </header>

        <div className="shell">
          <aside className={`sidebar${sidebarOpen?"":" closed"}`}>
            <div style={{ padding:"13px 14px 7px", flexShrink:0 }}>
              <span style={{ fontFamily:"'Azeret Mono',monospace", fontSize:"0.6rem", color:"rgba(255,255,255,0.25)", letterSpacing:"0.14em" }}>LISTA — {playlist.length}</span>
            </div>
            {playlist.length>0&&(
              <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar..."
                style={{ margin:"0 10px 8px", padding:"7px 10px", borderRadius:8, border:"1px solid rgba(255,255,255,0.12)", background:"rgba(255,255,255,0.04)", color:"#fff", fontFamily:"'Syne',sans-serif", fontSize:"0.76rem", outline:"none", flexShrink:0 }} />
            )}
            {playlist.length===0&&(
              <div onClick={openFiles} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!isElectron)addFromInput(e.dataTransfer.files);}}
                style={{ margin:"8px 10px", borderRadius:10, border:"1.5px dashed rgba(255,255,255,0.09)", padding:"28px 14px", textAlign:"center", cursor:"pointer", transition:"border-color 0.2s" }}
                onMouseEnter={e=>e.currentTarget.style.borderColor="rgba(255,255,255,0.22)"} onMouseLeave={e=>e.currentTarget.style.borderColor="rgba(255,255,255,0.09)"}
              >
                <div style={{ fontSize:26, marginBottom:7, opacity:0.3 }}>↑</div>
                <p style={{ fontFamily:"'Syne',sans-serif", fontSize:"0.76rem", color:"rgba(255,255,255,0.26)" }}>{isElectron?"Clic para abrir":"Arrastra o clic"}</p>
              </div>
            )}
            {visible.map(([t,i])=>(
              <div key={t.id} className={`pl-item${i===idx?" active":""}`} onClick={()=>playAt(i)}>
                <span style={{ fontFamily:"'Azeret Mono',monospace", fontSize:"0.56rem", color:"rgba(255,255,255,0.2)", minWidth:16 }}>{String(i+1).padStart(2,"0")}</span>
                <span style={{ fontFamily:"'Syne',sans-serif", fontSize:"0.78rem", color:i===idx?"#fff":"rgba(255,255,255,0.4)", fontWeight:i===idx?600:400, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>
                  {t.type==="video"?"▷ ":""}{meta[t.id]?.title||t.name}
                </span>
                {i===idx&&playing&&(
                  <div style={{ marginLeft:"auto", display:"flex", gap:2, alignItems:"flex-end", height:14, flexShrink:0 }}>
                    {[1,1.5,0.8].map((h,j)=>(
                      <div key={j} style={{ width:2, background:accent, borderRadius:1, height:`${h*8}px`, opacity:0.7, animation:`pulse ${0.6+j*0.2}s ease-in-out infinite` }} />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </aside>

          <div className="main">
            <div style={{ display:"flex", borderBottom:"1px solid rgba(255,255,255,0.06)", flexShrink:0 }}>
              {[["lyrics","LETRA"],["video","VIDEO"]].map(([k,l])=>(
                <button key={k} className={`tab-btn${tab===k?" active":""}`} onClick={()=>setTab(k)}
                  style={{ color:tab===k?accent:"rgba(255,255,255,0.25)", borderBottomColor:tab===k?accent:"transparent" }}
                >{l}</button>
              ))}
            </div>
            {track && lyrics.length>0 && (
              <div style={{ display:"flex", justifyContent:"flex-end", alignItems:"center", flexWrap:"wrap", gap:6, padding:"6px 10px", fontFamily:"'Azeret Mono',monospace", fontSize:"0.6rem", color:"rgba(255,255,255,0.4)" }}>
                <span>{synced || aiLines ? "Sincronía" : "Letra sin tiempos (aproximada)"} {offset>0?"+":""}{offset.toFixed(1)}s</span>
                <button className="btn-ghost" title="Atrasar letra ([)" onClick={()=>nudge(-0.2)}>−</button>
                <button className="btn-ghost" title="Adelantar letra (])" onClick={()=>nudge(0.2)}>+</button>
                {versions.list.length>1 && !loadSyncs()[track.name] && <button className="btn-ghost" title="Probar otra letra" onClick={nextVersion}>Versión {versions.at+1}/{versions.list.length}</button>}
                <button className="btn-ghost" onClick={()=>setSyncing(true)}>Sincronizar a mano</button>
                {!loadSyncs()[track.name] && <button className="btn-ghost" title="La primera vez descarga el modelo (necesita internet)" style={aiOn ? { borderColor:"#fff", color:"#fff" } : undefined} onClick={toggleAi}>✨ Sincronía IA: {aiOn ? "sí" : "no"}</button>}
                {aiOn && ai.source===lyrics && ai.status && <span>{ai.status}</span>}
                {loadSyncs()[track.name] && <button className="btn-ghost" onClick={()=>{storeSync(null);setResync(n=>n+1);}}>Borrar la mía</button>}
              </div>
            )}
            <div style={{ flex:1, overflow:"hidden", position:"relative" }}>
              <div style={{ position:"absolute", inset:0, display:tab==="lyrics"?"block":"none" }}>
                <LyricsOverlay lines={shown} mediaRef={mediaRef} loading={lyricsLoading} accent={accent} offset={offset} />
              </div>
              <div id="video-slot" style={{ position:"absolute", inset:0, display:tab==="video"?"block":"none", background:"#000", overflow:"hidden" }}>
                {!isVideo && (
                  <div style={{ width:"100%", height:"100%", display:"flex", alignItems:"center", justifyContent:"center" }}>
                    <div style={{ textAlign:"center", color:"rgba(255,255,255,0.13)" }}>
                      <div style={{ fontSize:44, marginBottom:12 }}>▷</div>
                      <p style={{ fontFamily:"'Syne',sans-serif", fontSize:"0.8rem" }}>{track?"Solo audio":"Carga un video"}</p>
                    </div>
                  </div>
                )}
                {isVideo&&videoLyrics&&(
                  <div style={{ position:"absolute", inset:0, zIndex:10, background:"linear-gradient(to top, rgba(0,0,0,0.8) 0%, rgba(0,0,0,0.2) 55%, transparent 100%)", pointerEvents:"none" }}>
                    <div style={{ position:"absolute", bottom:0, left:0, right:0, height:"65%" }}>
                      <LyricsOverlay lines={shown} mediaRef={mediaRef} loading={lyricsLoading} accent={accent} offset={offset} />
                    </div>
                  </div>
                )}
                {isVideo&&(
                  <div style={{ position:"absolute", bottom:14, right:14, zIndex:20 }}>
                    <button className={`vbtn${videoLyrics?" on":""}`} onClick={()=>setVL(v=>!v)}>
                      {videoLyrics?"✕ Letra":"♪ Letra"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div style={{ background:"rgba(0,0,0,0.2)", borderTop:"1px solid rgba(255,255,255,0.05)", flexShrink:0 }}>
          <Viz playing={playing} analyserRef={analyserRef} theme={theme} />
        </div>

        <footer ref={footerRef} style={{ padding:"13px 20px 18px", borderTop:"1px solid rgba(255,255,255,0.06)", flexShrink:0, backdropFilter:"blur(12px)" }}>
          <div style={{ display:"flex", alignItems:"center", gap:12 }}>
            {info.cover && <img src={info.cover} alt="" style={{ width:48, height:48, borderRadius:8, objectFit:"cover", flexShrink:0 }} />}
            <div style={{ flex:1, minWidth:0, fontFamily:"'Syne',sans-serif", whiteSpace:"nowrap" }}>
              <div style={{ fontWeight:700, fontSize:"clamp(0.9rem,2.5vw,1.1rem)", color:"#fff", overflow:"hidden", textOverflow:"ellipsis" }}>{title||"Sin canción"}</div>
              {(info.artist||info.album) && (
                <div style={{ fontSize:"0.74rem", color:"rgba(255,255,255,0.45)", overflow:"hidden", textOverflow:"ellipsis" }}>{[info.artist,info.album].filter(Boolean).join(" — ")}</div>
              )}
            </div>
          </div>
          <Progress key={isVideo?"v":"a"} mediaRef={mediaRef} trackName={title} accent={accent} />
          {eqOpen && (
            <div style={{ display:"flex", flexWrap:"wrap", gap:12, alignItems:"center", justifyContent:"center", marginBottom:12, fontFamily:"'Azeret Mono',monospace", fontSize:"0.6rem", color:"rgba(255,255,255,0.45)" }}>
              {EQ_BANDS.map((f,i)=>(
                <label key={f} style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:5 }}>
                  <span>{eq[i]>0?"+":""}{eq[i]} dB</span>
                  <input type="range" min={-12} max={12} step={1} value={eq[i]} style={{ width:76 }}
                    onChange={e=>setEq(v=>v.map((g,j)=>j===i?+e.target.value:g))} />
                  <span>{f>=1000?`${f/1000}k`:f} Hz</span>
                </label>
              ))}
              <div style={{ display:"flex", gap:5, flexWrap:"wrap" }}>
                {Object.entries(EQ_PRESETS).map(([n,v])=>(
                  <button key={n} className="btn-ghost" onClick={()=>setEq(v)}>{n}</button>
                ))}
              </div>
            </div>
          )}
          <div style={{ display:"flex", alignItems:"center" }}>
            <div style={{ display:"flex", alignItems:"center", gap:7, flex:1 }}>
              <span style={{ fontSize:"0.7rem", opacity:0.35 }}>{vol===0?"🔇":vol<0.5?"🔉":"🔊"}</span>
              <input type="range" min={0} max={1} step={0.01} value={vol} onChange={e=>setVol(+e.target.value)} style={{ maxWidth:80, accentColor:accent }} />
            </div>
            <div style={{ display:"flex", alignItems:"center", gap:10 }}>
              <button className="ctrl-btn" title="Aleatorio" aria-pressed={shuffle} onClick={()=>{historyRef.current=[];setShuffle(s=>!s);}} style={shuffle?{color:accent}:undefined}>⇄</button>
              <button className="ctrl-btn" onClick={prev} title="Anterior"><IconPrev /></button>
              <button className="play-btn" onClick={togglePlay} style={{ background:accent }}>
                {playing ? <IconPause color={bgColor||"#111"} /> : <IconPlay color={bgColor||"#111"} />}
              </button>
              <button className="ctrl-btn" onClick={()=>next()} title="Siguiente"><IconNext /></button>
              <button className="ctrl-btn" title={{off:"Repetir: no",all:"Repetir lista",one:"Repetir canción"}[repeat]} onClick={()=>setRepeat(r=>r==="off"?"all":r==="all"?"one":"off")} style={repeat!=="off"?{color:accent}:undefined}>↻{repeat==="one"?"1":""}</button>
            </div>
            <div style={{ flex:1, display:"flex", justifyContent:"flex-end" }}>
              {isElectron && <button className="btn-ghost" title="Mini reproductor" onClick={()=>window.electronAPI.toggleMini()} style={{ marginRight:6 }}>▣ Mini</button>}
              {isElectron && <button className="btn-ghost" title="Mostrar en el escritorio" onClick={toggleDesktop} style={{ marginRight:6, ...(desktop?{color:accent,borderColor:accent}:{}) }}>🖥 Escritorio</button>}
              <button className="btn-ghost" title="Modo escenario (F)" onClick={()=>setStage(true)} style={{ marginRight:6 }}>✦ Escena</button>
              <button className="btn-ghost" onClick={()=>setEqOpen(o=>!o)} style={eqOpen?{color:accent,borderColor:accent}:undefined}>EQ</button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
