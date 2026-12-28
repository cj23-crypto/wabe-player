import { useEffect, useMemo, useRef } from "react";
import astronaut from "./astronauta.png";

/* Escena del astronauta: cada elemento se mueve por separado y salta con los graves */
const ARROW = "M50 4 L96 52 H70 V96 H30 V52 H4 Z"; // apunta hacia arriba
const ARROWS = [["#c855ff",-35,"22%","4%"], ["#ff55cc",-105,"4%","37%"], ["#55d4ff",80,"83%","28%"], ["#66ffa0",195,"73%","70%"]];
const NOTES = [[42,6,5],[91,8,8],[22,35,7],[77,33,6],[22,67,4],[29,85,6],[65,85,4],[10,14,4]];
const PLANETS = [["-9vmin","-12vmin",null,null,34], [null,null,"-10vmin","-14vmin",38], ["-8vmin",null,null,"-13vmin",30]];

export default function Space({ words, word, title, playing, analyserRef }) {
  const root = useRef();
  const noise = useRef(), warp = useRef(), shake = useRef();
  const stars = useMemo(() => Array.from({ length:70 }, (_, i) => ({
    left:(i * 137.5) % 100, top:(i * 61.8 + (i % 7) * 13) % 100, size:i % 9 === 0 ? 9 : 2 + (i % 3), delay:(i % 11) * 0.3 })), []);

  useEffect(() => {
    let id, level = 0, frame = -1;
    const tick = (now) => {
      const analyser = analyserRef?.current;
      let hit = 0;
      if (playing && analyser) {
        const data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(data);
        const bass = (data[1] + data[2] + data[3] + data[4]) / (4 * 255);
        hit = Math.max(0, (bass - 0.45) / 0.55);
      } else if (playing) hit = Math.max(0, Math.sin(now / 80)) ** 8; // escritorio: pulso fijo
      level = Math.max(hit, level * 0.88);
      root.current?.style.setProperty("--beat", level.toFixed(3));
      // Temblor de dibujo animado: cambia 12 veces por segundo, más fuerte en cada golpe
      const next = Math.floor(now / 83);
      if (playing && next !== frame && shake.current) {
        frame = next;
        noise.current.setAttribute("seed", frame % 5);
        warp.current.setAttribute("scale", (6 + level * 12).toFixed(1));
        const r = () => Math.random() - 0.5, force = 0.5 + level * 2.5;
        shake.current.style.transform = `translate(${r() * force}vmin, ${r() * force}vmin) rotate(${r() * force}deg)`;
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, analyserRef]);

  const run = playing ? "running" : "paused";
  const move = (animation) => ({ animation, animationPlayState:run });
  return (
    <div ref={root} style={{ position:"absolute", inset:0, overflow:"hidden", background:"radial-gradient(ellipse at 50% 45%, #1b0840, #07010f 70%)", "--beat":0 }}>
      <style>{`
        @keyframes spFloat{0%,100%{transform:translate(-2vmin,2vmin) rotate(-7deg)}50%{transform:translate(2vmin,-3vmin) rotate(8deg)}}
        @keyframes spBob{0%,100%{transform:translateY(-1.5vmin) rotate(-6deg)}50%{transform:translateY(2vmin) rotate(8deg)}}
        @keyframes spTwinkle{0%,100%{opacity:.25;scale:.7}50%{opacity:1;scale:1.3}}
        @keyframes spRing{to{stroke-dashoffset:-1000}}
        @keyframes spSpin{to{rotate:360deg}}
        @keyframes spWord{from{transform:translateY(1em) scale(.6);opacity:0}to{transform:none;opacity:1}}
      `}</style>
      <svg width="0" height="0" style={{ position:"absolute" }}>
        <filter id="spBoil" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence ref={noise} type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="1" />
          <feDisplacementMap ref={warp} in="SourceGraphic" scale="6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      {stars.map((s, i) => (
        <div key={i} style={{ position:"absolute", left:`${s.left}%`, top:`${s.top}%`, width:s.size, height:s.size, background:"#e9c8ff", borderRadius:s.size > 6 ? 0 : "50%", clipPath:s.size > 6 ? "polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%)" : "none", ...move(`spTwinkle ${2 + (i % 4)}s ease-in-out ${s.delay}s infinite`) }} />
      ))}
      {PLANETS.map(([left, top, right, bottom, size], i) => (
        <div key={i} style={{ position:"absolute", left:left ?? undefined, top:top ?? undefined, right:right ?? undefined, bottom:bottom ?? undefined, width:`${size}vmin`, height:`${size}vmin`, borderRadius:"50%", background:"radial-gradient(circle at 30% 35%, #2a0a5e 0 9%, transparent 10%), radial-gradient(circle at 62% 60%, #2a0a5e 0 14%, transparent 15%), radial-gradient(circle at 68% 26%, #2a0a5e 0 6%, transparent 7%), #5b17b8", boxShadow:"inset -3vmin -3vmin 6vmin #1b0440, 0 0 3vmin #8a2be2", ...move(`spSpin ${60 + i * 20}s linear infinite`) }} />
      ))}
      <svg viewBox="0 0 1600 900" style={{ position:"absolute", inset:0, width:"100%", height:"100%" }}>
        <ellipse cx="800" cy="430" rx="660" ry="220" transform="rotate(-22 800 430)" fill="none" stroke="#c46bff" strokeWidth="9" strokeLinecap="round" pathLength="1000" strokeDasharray="330 170" style={{ filter:"drop-shadow(0 0 14px #a855f7)", ...move("spRing 7s linear infinite") }} />
      </svg>
      <div style={{ position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center" }}>
        <div style={{ transform:"scale(calc(1 + var(--beat) * .07))" }}>
          <div ref={shake}>
          <img src={astronaut} alt="" style={{ display:"block", height:"66vmin", filter:"url(#spBoil) drop-shadow(0 0 3vmin #7c3aed)", ...move("spFloat 6s ease-in-out infinite") }} />
          </div>
        </div>
      </div>
      {ARROWS.map(([color, angle, left, top], i) => (
        <div key={color} style={{ position:"absolute", left, top, width:"17vmin", height:"17vmin", transform:"scale(calc(1 + var(--beat) * .35))", filter:`drop-shadow(0 0 calc(1vmin + var(--beat) * 4vmin) ${color})` }}>
          <div style={{ ...move(`spBob ${3 + i * 0.6}s ease-in-out infinite`), filter:"url(#spBoil)" }}>
            <svg viewBox="-8 -8 116 116" style={{ display:"block", transform:`rotate(${angle}deg)` }}>
              <path d={ARROW} fill={color} stroke={color} strokeWidth="14" strokeLinejoin="round" />
              <path d={ARROW} fill="none" stroke="#14062b" strokeWidth="5" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      ))}
      {NOTES.map(([x, y, size], i) => (
        <div key={i} style={{ position:"absolute", left:`${x}%`, top:`${y}%`, fontSize:`${size + 2}vmin`, color:"#fff", textShadow:"0 0 2vmin #c46bff", filter:"url(#spBoil)", translate:"0 calc(var(--beat) * -3vmin)", ...move(`spBob ${2.5 + (i % 3)}s ease-in-out ${i * -0.4}s infinite`) }}>{i % 2 ? "♪" : "♫"}</div>
      ))}
      <div style={{ position:"absolute", left:"5%", right:"5%", bottom:"8vh", display:"flex", flexWrap:"wrap", justifyContent:"center", gap:"0 .3em", fontWeight:800, fontSize:"5.5vmin", color:"#fff", textShadow:"0 0 1vmin #000, 0 0 3vmin #000" }}>
        {words.length ? words.map((w, i) => (
          <span key={`${w}${i}`} style={{ display:"inline-block", color:i === word ? "#ff8ae2" : "#fff", opacity:i <= word ? 1 : 0.4, animation:"spWord .2s ease-out both", transition:"color .15s, opacity .15s" }}>{w}</span>
        )) : <span>{title}</span>}
      </div>
    </div>
  );
}
