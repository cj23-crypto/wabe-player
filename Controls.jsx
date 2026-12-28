/* Botones dibujados en SVG (los emoji se ven distintos en cada Windows) */
const PATHS = {
  prev: "M5 4h2.5v12H5zM16 4v12L8 10z",
  next: "M12.5 4H15v12h-2.5zM4 4l8 6-8 6z",
  play: "M6 3.5 17 10 6 16.5z",
  pause: "M5 4h3.5v12H5zM11.5 4H15v12h-3.5z",
};
const Button = ({ name, size, main, title, onClick }) => (
  <button title={title} onClick={onClick} onMouseDown={e => e.preventDefault()} className="ctl"
    style={{ width:size, height:size, borderRadius:"50%", border:"none", padding:0, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", background:main ? "#fff" : "rgba(255,255,255,.12)", color:main ? "#111" : "#fff" }}>
    <svg width="48%" height="48%" viewBox="0 0 20 20" fill="currentColor"><path d={PATHS[name]} /></svg>
  </button>
);
export default function Controls({ playing, onPrev, onToggle, onNext, size = 40 }) {
  return (
    <div onDoubleClick={e => e.stopPropagation()} style={{ display:"flex", justifyContent:"center", alignItems:"center", gap:14 }}>
      <style>{`.ctl{transition:transform .2s cubic-bezier(.2,1.8,.4,1),filter .2s}.ctl:hover{transform:scale(1.12);filter:brightness(1.3)}.ctl:active{transform:scale(.88)}`}</style>
      <Button name="prev" title="Anterior" size={size} onClick={onPrev} />
      <Button name={playing ? "pause" : "play"} title={playing ? "Pausar" : "Reproducir"} size={size * 1.3} main onClick={onToggle} />
      <Button name="next" title="Siguiente" size={size} onClick={onNext} />
    </div>
  );
}
