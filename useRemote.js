import { useEffect, useRef, useState } from "react";

/* Ventanas secundarias: reciben el estado del reproductor principal */
export default function useRemote() {
  const [state, setState] = useState({ lines: [] });
  const last = useRef({ time: 0, duration: 0, playing: false, at: 0 });
  // Reloj propio entre actualizaciones para que la letra no vaya a saltos
  const mediaRef = useRef({
    get duration() { return last.current.duration || 0; },
    get currentTime() {
      const s = last.current;
      return s.time + (s.playing ? (Date.now() - s.at) / 1000 : 0);
    },
  });
  useEffect(() => window.electronAPI.onPlayerState((s) => {
    if (s.time !== undefined) last.current = s;
    setState(old => ({ ...old, ...s }));
  }), []);
  return [state, mediaRef];
}
