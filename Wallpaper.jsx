import Stage from "./Stage.jsx";
import useRemote from "./useRemote.js";

/* Ventana del escritorio */
export default function Wallpaper() {
  const [state, mediaRef] = useRemote();
  return <Stage wallpaper mediaRef={mediaRef} {...state} lines={state.lines || []} />;
}
