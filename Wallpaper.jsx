import { useEffect, useRef, useState } from "react";
import Stage from "./Stage.jsx";

/* Ventana del escritorio: recibe el estado del reproductor y dibuja la escena */
export default function Wallpaper() {
  const [state, setState] = useState({ lines: [] });
  const last = useRef({ time: 0, playing: false, at: 0 });
  // Reloj propio entre actualizaciones para que la letra no vaya a saltos
  const mediaRef = useRef({
    get duration() { return last.current.duration || 0; },
    get currentTime() {
      const s = last.current;
      return s.time + (s.playing ? (Date.now() - s.at) / 1000 : 0);
    },
  });
  useEffect(() => window.electronAPI.onWallpaperState((s) => {
    if (s.time !== undefined) last.current = s;
    setState(old => ({ ...old, ...s }));
  }), []);
  return <Stage wallpaper mediaRef={mediaRef} {...state} lines={state.lines || []} />;
}
