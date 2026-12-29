import { useEffect, useMemo, useRef } from "react";
import astronaut from "./astronauta.png";

/* Escena del astronauta: cada elemento se mueve por separado y salta con los graves */
const ARROW = "M50 4 L96 52 H70 V96 H30 V52 H4 Z"; // apunta hacia arriba
const ARROWS = [[0,-35,"22%","4%"], [70,-105,"4%","37%"], [180,80,"83%","28%"], [260,195,"73%","70%"]];
const NOTES = [[42,6,5],[91,8,8],[22,35,7],[77,33,6],[22,67,4],[29,85,6],[65,85,4],[10,14,4]];
const PLANETS = [["-9vmin","-12vmin",null,null,34], [null,null,"-10vmin","-14vmin",38], ["-8vmin",null,null,"-13vmin",30]];

// Tono principal de cada tema; el dibujo original es morado (265°)
const THEME_HUES = { wave:320, cyber:185, amber:32, nordic:150, stealth:220 };

const fit = (text, max, width) => `min(${max}vmin, ${width / (Math.max(2, text.length) * 0.82)}vw)`;
const extrude = (color) => [1, 2, 3, 4, 5, 6].map(n => `${n}px ${n}px 0 ${color}`).join(",") + ", 14px 18px 30px rgba(0,0,0,.5)";

export default function Space({ words, word, title, playing, analyserRef, theme, hue }) {
  // El tema da el color principal y la carátula el secundario
  const cover = hue && hue.s > 0 ? hue.h : null;
  const main = theme === "cover" && cover !== null ? cover : THEME_HUES[theme] ?? 265;
  let second = cover ?? main + 140;
  if (Math.abs(((second - main + 540) % 360) - 180) < 45) second = main + 140; // que contrasten
  const sat = theme === "stealth" && cover === null ? 25 : 90;
  const c = (h, l, s = sat) => `hsl(${(h + 720) % 360}, ${s}%, ${l}%)`;
  const tint = `hue-rotate(${main - 265}deg) saturate(${sat / 70})`;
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
    <div ref={root} style={{ position:"absolute", inset:0, overflow:"hidden", background:`radial-gradient(circle at 15% 85%, ${c(second, 24)}, transparent 55%), radial-gradient(circle at 88% 12%, ${c(main + 60, 24)}, transparent 55%), radial-gradient(ellipse at 50% 45%, ${c(main, 22)}, ${c(main, 4)} 75%)`, "--beat":0 }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@900&display=swap');
        @keyframes spFloat{0%,100%{transform:translate(-2vmin,2vmin) rotate(-7deg)}50%{transform:translate(2vmin,-3vmin) rotate(8deg)}}
        @keyframes spBob{0%,100%{transform:translateY(-1.5vmin) rotate(-6deg)}50%{transform:translateY(2vmin) rotate(8deg)}}
        @keyframes spTwinkle{0%,100%{opacity:.25;scale:.7}50%{opacity:1;scale:1.3}}
        @keyframes spRing{to{stroke-dashoffset:-1000}}
        @keyframes spSpin{to{rotate:360deg}}
        @keyframes spSlam{from{opacity:0;transform:translateX(45vw) scale(1.7) rotateY(-55deg);filter:blur(14px)}to{opacity:1;transform:none;filter:blur(0)}}
        @keyframes spUp{from{transform:translateY(35vmin) scale(1.6);opacity:.4}to{transform:none;opacity:1}}
      `}</style>
      <svg width="0" height="0" style={{ position:"absolute" }}>
        <filter id="spBoil" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence ref={noise} type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="1" />
          <feDisplacementMap ref={warp} in="SourceGraphic" scale="6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      {stars.map((s, i) => (
        <div key={i} style={{ position:"absolute", left:`${s.left}%`, top:`${s.top}%`, width:s.size, height:s.size, background:c(i % 3 === 0 ? second : i % 3 === 1 ? main + 60 : main, 85), borderRadius:s.size > 6 ? 0 : "50%", clipPath:s.size > 6 ? "polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%)" : "none", ...move(`spTwinkle ${2 + (i % 4)}s ease-in-out ${s.delay}s infinite`) }} />
      ))}
      {PLANETS.map(([left, top, right, bottom, size], i) => (
        <div key={i} style={{ position:"absolute", left:left ?? undefined, top:top ?? undefined, right:right ?? undefined, bottom:bottom ?? undefined, width:`${size}vmin`, height:`${size}vmin`, borderRadius:"50%", background:`radial-gradient(circle at 30% 35%, ${c([second, main, main + 70][i], 25)} 0 9%, transparent 10%), radial-gradient(circle at 62% 60%, ${c([second, main, main + 70][i], 25)} 0 14%, transparent 15%), radial-gradient(circle at 68% 26%, ${c([second, main, main + 70][i], 25)} 0 6%, transparent 7%), ${c([second, main, main + 70][i], 46)}`, boxShadow:`inset -3vmin -3vmin 6vmin ${c([second, main, main + 70][i], 12)}, 0 0 3vmin ${c([second, main, main + 70][i], 55)}`, ...move(`spSpin ${60 + i * 20}s linear infinite`) }} />
      ))}
      <svg viewBox="0 0 1600 900" style={{ position:"absolute", inset:0, width:"100%", height:"100%" }}>
        <ellipse cx="800" cy="430" rx="660" ry="220" transform="rotate(-22 800 430)" fill="none" stroke={c(second, 68)} strokeWidth="9" strokeLinecap="round" pathLength="1000" strokeDasharray="330 170" style={{ filter:`drop-shadow(0 0 14px ${c(second, 55)})`, ...move("spRing 7s linear infinite") }} />
      </svg>
      <div style={{ position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center" }}>
        <div style={{ transform:"scale(calc(1 + var(--beat) * .07))" }}>
          <div ref={shake}>
          <img src={astronaut} alt="" style={{ display:"block", height:"66vmin", filter:`url(#spBoil) ${tint} drop-shadow(0 0 3vmin ${c(second, 55)})`, ...move("spFloat 6s ease-in-out infinite") }} />
          </div>
        </div>
      </div>
      {ARROWS.map(([shift, angle, left, top], i) => { const color = c(main + shift, 66); return (
        <div key={shift} style={{ position:"absolute", left, top, width:"17vmin", height:"17vmin", transform:"scale(calc(1 + var(--beat) * .35))", filter:`drop-shadow(0 0 calc(1vmin + var(--beat) * 4vmin) ${color})` }}>
          <div style={{ ...move(`spBob ${3 + i * 0.6}s ease-in-out infinite`), filter:"url(#spBoil)" }}>
            <svg viewBox="-8 -8 116 116" style={{ display:"block", transform:`rotate(${angle}deg)` }}>
              <path d={ARROW} fill={color} stroke={color} strokeWidth="14" strokeLinejoin="round" />
              <path d={ARROW} fill="none" stroke="#14062b" strokeWidth="5" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      ); })}
      {NOTES.map(([x, y, size], i) => (
        <div key={i} style={{ position:"absolute", left:`${x}%`, top:`${y}%`, fontSize:`${size + 2}vmin`, color:c(i % 2 ? second : main + 60, 80), textShadow:`0 0 2vmin ${c(main, 65)}`, filter:"url(#spBoil)", translate:"0 calc(var(--beat) * -3vmin)", ...move(`spBob ${2.5 + (i % 3)}s ease-in-out ${i * -0.4}s infinite`) }}>{i % 2 ? "♪" : "♫"}</div>
      ))}
      {/* Letra gigante en 3D por encima de los dibujos: palabra anterior arriba, actual abajo */}
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", justifyContent:"center", perspective:"900px", pointerEvents:"none", fontFamily:"'Montserrat','Arial Black',sans-serif", fontWeight:900, textTransform:"uppercase", lineHeight:0.95, whiteSpace:"nowrap" }}>
        {words.length ? (
          <div style={{ transform:"rotate(-6deg) rotateY(-14deg)", transformStyle:"preserve-3d" }}>
            {word > 0 && (
              <div key={`a${word}${words[word - 1]}`} style={{ alignSelf:"flex-start", marginLeft:"6vw", fontSize:fit(words[word - 1], 19, 62), color:c(main - 130, 58, 100), textShadow:extrude(c(main - 130, 28)), animation:"spUp .18s ease-out both" }}>{words[word - 1]}</div>
            )}
            <div key={`b${word}${words[word]}`} style={{ textAlign:"center", fontSize:fit(words[word] || "", 34, 98), color:c(main, 90, 100), textShadow:extrude(c(main, 52)), animation:"spSlam .26s cubic-bezier(.2,1.4,.4,1) both" }}>{words[word]}</div>
          </div>
        ) : (
          <div style={{ textAlign:"center", alignSelf:"center", marginTop:"70vh", fontSize:"4.5vmin", color:"#fff", textShadow:extrude("#000") }}>{title}</div>
        )}
      </div>
    </div>
  );
}
