import { useEffect, useRef, useState } from "react";
import Controls from "./Controls.jsx";
import useRemote from "./useRemote.js";

/* Mini reproductor junto a la barra de tareas */
const fmt = (t) => `${Math.floor((t || 0) / 60)}:${String(Math.floor((t || 0) % 60)).padStart(2, "0")}`;

export default function Mini() {
  const [s, mediaRef] = useRemote();
  const lines = s.lines || [];
  const [line, setLine] = useState(-1);
  const bar = useRef(), time = useRef(), active = useRef();
  useEffect(() => {
    const id = setInterval(() => {
      const t = mediaRef.current.currentTime, d = mediaRef.current.duration;
      let found = -1;
      for (let i = 0; i < lines.length; i++) if (t + (s.offset || 0) + 0.2 >= lines[i].time) found = i;
      setLine(found);
      if (bar.current) bar.current.style.width = `${d ? Math.min(100, (t / d) * 100) : 0}%`;
      if (time.current) time.current.textContent = `${fmt(t)} / ${fmt(d)}`;
    }, 50);
    return () => clearInterval(id);
  }, [lines, s.offset]);
  useEffect(() => { active.current?.scrollIntoView({ behavior:"smooth", block:"center" }); }, [line, lines]);
  const send = (type, value) => window.electronAPI.playerCommand({ type, value });
  const seek = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    send("seek", (e.clientX - r.left) / r.width);
  };
  const ellipsis = { whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" };
  return (
    <div style={{ position:"fixed", inset:0, display:"flex", gap:18, padding:"30px 18px 14px", color:"#fff", fontFamily:"'Syne',Segoe UI,sans-serif", background:"linear-gradient(135deg,#7a1fa2,#35125f 55%,#140a2e)", border:"1px solid rgba(255,255,255,.2)" }}>
      {/* Sin barras de desplazamiento */}
      <style>{`::-webkit-scrollbar{display:none}body{overflow:hidden;margin:0}`}</style>
      {/* Barra para arrastrar la pestaña */}
      <div style={{ position:"absolute", top:0, left:0, right:0, height:28, display:"flex", justifyContent:"flex-end", WebkitAppRegion:"drag" }}>
        {[["⤢","Abrir Wave Player","open"],["—","Minimizar","minimize"],["✕","Cerrar Wave Player","quit"]].map(([icon,label,type])=>(
          <button key={type} title={label} onClick={async ()=>{
            if (type === "open") {
              // la pestaña se lanza hacia la app
              const out = document.body.animate([{ transform:"none", opacity:1 }, { transform:"translate(-18%,-18%) scale(1.3)", opacity:0, filter:"blur(8px)" }], { duration:220, easing:"ease-in", fill:"forwards" });
              await out.finished;
              send(type);
              setTimeout(() => out.cancel(), 400);
            } else send(type);
          }} style={{ WebkitAppRegion:"no-drag", width:34, border:"none", background:"none", color:"#fff", opacity:0.7, fontSize:14, cursor:"pointer" }}>{icon}</button>
        ))}
      </div>
      <div style={{ width:220, flexShrink:0, display:"flex", flexDirection:"column" }}>
        {s.cover ? <img src={s.cover} alt="" style={{ width:110, height:110, objectFit:"cover", borderRadius:12, alignSelf:"center" }} />
          : <div style={{ width:110, height:110, borderRadius:12, alignSelf:"center", background:"rgba(255,255,255,.1)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:44 }}>♫</div>}
        <div style={{ ...ellipsis, fontWeight:700, marginTop:10, fontSize:14 }}>{s.title || "Sin canción"}</div>
        <div style={{ ...ellipsis, fontSize:12, opacity:0.65, minHeight:16 }}>{s.artist}</div>
        <div onClick={seek} style={{ padding:"6px 0", cursor:"pointer" }}>
          <div style={{ height:4, borderRadius:9, background:"rgba(255,255,255,.22)" }}><div ref={bar} style={{ height:"100%", borderRadius:9, background:"#fff" }} /></div>
        </div>
        <div ref={time} style={{ fontSize:11, opacity:0.6, marginBottom:8 }} />
        <Controls size={34} playing={s.playing} onPrev={() => send("prev")} onToggle={() => send("toggle")} onNext={() => send("next")} />
      </div>
      <div style={{ flex:1, overflowY:"auto", scrollbarWidth:"none", padding:"90px 0" }}>
        {!lines.length && <div style={{ opacity:0.5 }}>{s.loading ? "Buscando letra..." : "Sin letra"}</div>}
        {lines.map((l, i) => (
          <p key={i} ref={i === line ? active : null} style={{ margin:"0 0 12px", fontSize:17, fontWeight:800, lineHeight:1.25, opacity:i === line ? 1 : 0.32, transform:`scale(${i === line ? 1 : 0.94})`, transformOrigin:"left", transition:"all .15s cubic-bezier(.2,1.4,.4,1)" }}>{l.text}</p>
        ))}
      </div>
    </div>
  );
}
