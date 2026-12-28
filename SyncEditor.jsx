import { useEffect, useRef, useState } from "react";

/* Sincronizar a mano: se marca el inicio de cada palabra (o línea) al oírla */
const REACTION = 0.12; // lo que se tarda en reaccionar al oír

export default function SyncEditor({ lines, mediaRef, onSave, onCancel, onPlay }) {
  const [mode, setMode] = useState(null); // "word" | "line"
  const [marks, setMarks] = useState([]);
  const units = useRef([]);

  const begin = (m) => {
    units.current = lines.flatMap((l, li) =>
      (m === "word" ? l.text.split(/\s+/) : [l.text]).map(text => ({ li, text })));
    setMode(m); setMarks([]);
    mediaRef.current.currentTime = 0;
    onPlay();
  };
  const mark = () => {
    if (!mode || marks.length >= units.current.length) return;
    const next = [...marks, Math.max(0, mediaRef.current.currentTime - REACTION)];
    setMarks(next);
    if (next.length < units.current.length) return;
    onSave(lines.map((l, li) => {
      const times = next.filter((_, i) => units.current[i].li === li);
      return { time: times[0], text: l.text, words: mode === "word" ? times : null };
    }));
  };
  const undo = () => {
    if (!marks.length) return;
    mediaRef.current.currentTime = Math.max(0, marks[marks.length - 1] - 3);
    setMarks(marks.slice(0, -1));
  };

  useEffect(() => {
    // En captura, para que no lleguen a los atajos del reproductor
    const onKey = (e) => {
      if (e.key === "Enter") { if (!e.repeat) mark(); }
      else if (e.key === "Backspace") undo();
      else if (e.key === "Escape") onCancel();
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const i = marks.length;
  const btn = { background:"rgba(255,255,255,.08)", border:"1px solid rgba(255,255,255,.2)", color:"#fff", borderRadius:10, padding:"10px 18px", cursor:"pointer" };
  return (
    <div style={{ position:"fixed", inset:0, zIndex:150, background:"rgba(8,8,12,.96)", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:18, padding:24, textAlign:"center", color:"#fff", fontFamily:"'Syne',sans-serif" }}>
      {!mode ? (
        <>
          <h2>Sincronizar letra</h2>
          <p style={{ opacity:0.6, maxWidth:420 }}>La canción empieza desde cero. Presiona Enter (o el botón grande) justo cuando empiece cada palabra o línea.</p>
          <button style={btn} onClick={() => begin("word")}>Palabra por palabra (exacta)</button>
          <button style={btn} onClick={() => begin("line")}>Línea por línea (rápida)</button>
        </>
      ) : (
        <>
          <div style={{ opacity:0.4 }}>{units.current.slice(Math.max(0, i - 3), i).map(u => u.text).join(" · ")}</div>
          <div style={{ fontSize:"2.4rem", fontWeight:800 }}>{units.current[i]?.text}</div>
          <div style={{ opacity:0.6 }}>{units.current.slice(i + 1, i + 5).map(u => u.text).join(" · ")}</div>
          <button style={{ ...btn, padding:"28px 70px", fontSize:"1.2rem" }} onMouseDown={e => { e.preventDefault(); mark(); }}>Marcar (Enter)</button>
          <div style={{ fontSize:"0.75rem", opacity:0.5 }}>{i} / {units.current.length}</div>
          <button style={btn} onClick={undo}>Deshacer (Retroceso)</button>
        </>
      )}
      <button style={btn} onClick={onCancel}>Cancelar</button>
    </div>
  );
}
