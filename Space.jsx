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

// Posición del astronauta en cada composición: gigante, torre, curva y diagonal
const POSES = ["translate(0,5vh) scale(1.08)", "translate(24vw,0) scale(.95)", "translate(0,6vh) scale(.8)", "translate(-25vw,3vh) scale(1.02)"];

export default function Space({ words, word, line = 0, title, playing, analyserRef, theme, hue }) {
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

  // Cada verso usa una composición distinta, con palabras detrás y delante del astronauta
  const layout = words.length ? Math.abs(line) % POSES.length : 0;
  const cur = words[word] || "", prev = words[word - 1] || "", key = `${line}-${word}`;
  const main3d = { color:c(main, 90, 100), textShadow:extrude(c(main, 52)) };
  const alt3d = { color:c(main - 130, 62, 100), textShadow:extrude(c(main - 130, 28)) };
  const slam = "spSlam .26s cubic-bezier(.2,1.4,.4,1) both";
  const at = (style) => ({ position:"absolute", ...style });
  let back = null, front = null;
  if (words.length && layout === 0) { // palabra enorme detrás y su contorno por delante
    const big = { left:0, right:0, top:"50%", translate:"0 -62%", textAlign:"center", fontSize:fit(cur, 62, 96), rotate:"-5deg" };
    back = <div key={`g${key}`} style={at({ ...big, ...alt3d, animation:slam })}>{cur}</div>;
    front = (<>
      <div key={`o${key}`} style={at({ ...big, color:"transparent", WebkitTextStroke:`.35vmin ${c(main, 92, 100)}`, opacity:.55, animation:slam })}>{cur}</div>
      <div key={`p${key}`} style={at({ left:0, right:0, bottom:"15vh", textAlign:"center", fontSize:fit(prev, 13, 60), ...main3d, animation:"spUp .18s ease-out both" })}>{prev}</div>
    </>);
  } else if (words.length && layout === 1) { // torre de palabras a la izquierda
    const first = Math.max(0, word - 3);
    const tower = (inFront) => (
      <div style={at({ left:"5vw", top:0, bottom:0, display:"flex", flexDirection:"column", justifyContent:"center", transform:"rotateY(18deg) rotate(-4deg)" })}>
        {words.slice(first, word + 1).map((w, i) => { const now = first + i === word; return (
          <div key={`${line}-${first + i}`} style={{ fontSize:fit(w, now ? 27 : 19, now ? 62 : 46), ...((first + i) % 2 ? alt3d : main3d), visibility:now === inFront ? "visible" : "hidden", animation:now ? slam : "none" }}>{w}</div>
        ); })}
      </div>
    );
    back = tower(false); front = tower(true);
  } else if (words.length && layout === 2) { // el verso en curva alrededor, la palabra actual abajo
    const sung = words.slice(0, word + 1).join(" ");
    const size = Math.min(130, 1350 / (Math.max(8, words.join(" ").length) * 0.82));
    back = (
      <svg viewBox="0 0 1600 900" style={at({ inset:0, width:"100%", height:"100%", overflow:"visible" })}>
        <path id="spArc" d="M 260 560 A 540 420 0 0 1 1340 560" fill="none" />
        {[[9, c(main - 130, 28)], [0, c(main - 130, 70, 100)]].map(([d, color]) => (
          <text key={d} transform={`translate(${d} ${d})`} fill={color} fontSize={size}><textPath href="#spArc" startOffset="50%" textAnchor="middle">{sung}</textPath></text>
        ))}
      </svg>
    );
    front = <div key={`c${key}`} style={at({ left:0, right:0, bottom:"6vh", textAlign:"center", fontSize:fit(cur, 27, 90), rotate:"-3deg", ...main3d, animation:"spUp .2s cubic-bezier(.2,1.5,.4,1) both" })}>{cur}</div>;
  } else if (words.length) { // diagonal a la derecha: la anterior queda detrás
    const side = { right:"4vw", textAlign:"right", transform:"rotate(-11deg) rotateY(-20deg)" };
    back = <div key={`p${key}`} style={at({ ...side, top:"16vh", fontSize:fit(prev, 34, 74), ...alt3d, animation:"spUp .18s ease-out both" })}>{prev}</div>;
    front = <div key={`d${key}`} style={at({ ...side, bottom:"17vh", fontSize:fit(cur, 33, 66), ...main3d, animation:slam })}>{cur}</div>;
  }
  const lyrics = { position:"absolute", inset:0, perspective:"900px", pointerEvents:"none", fontFamily:"'Montserrat','Arial Black',sans-serif", fontWeight:900, textTransform:"uppercase", lineHeight:0.95, whiteSpace:"nowrap" };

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
      <div style={lyrics}>{back}</div>
      <div style={{ position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center", transform:POSES[layout], transition:"transform .55s cubic-bezier(.3,1.3,.5,1)" }}>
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
      {/* Letra por delante de los dibujos */}
      <div style={lyrics}>
        {words.length ? front : <div style={at({ left:0, right:0, bottom:"8vh", textAlign:"center", fontSize:"4.5vmin", color:"#fff", textShadow:extrude("#000") })}>{title}</div>}
      </div>
    </div>
  );
}
