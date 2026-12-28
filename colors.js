import { useEffect, useState } from "react";

/* Color principal de la carátula y los temas que salen de él */
export function useCoverHue(cover) {
  const [hue, setHue] = useState(null);
  useEffect(() => {
    if (!cover) { setHue(null); return; }
    let alive = true;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 24;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0, 24, 24);
      const d = g.getImageData(0, 0, 24, 24).data;
      // gana el tono con más color (los grises y negros casi no cuentan)
      const bins = Array.from({ length:12 }, () => ({ w:0, h:0, s:0 }));
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255;
        const max = Math.max(r, gr, b), diff = max - Math.min(r, gr, b);
        if (diff < 0.12) continue;
        let h = max === r ? (gr - b) / diff : max === gr ? (b - r) / diff + 2 : (r - gr) / diff + 4;
        h = (h * 60 + 360) % 360;
        const bin = bins[Math.floor(h / 30) % 12];
        bin.w += diff; bin.h += h * diff; bin.s += (diff / max) * diff;
      }
      const best = bins.reduce((a, b) => (b.w > a.w ? b : a));
      if (alive) setHue(best.w > 4 ? { h:Math.round(best.h / best.w), s:Math.round(40 + 55 * best.s / best.w) } : { h:0, s:0 });
    };
    img.src = cover;
    return () => { alive = false; };
  }, [cover]);
  return hue;
}

const hsl = (h, s, l) => `hsl(${(h + 360) % 360}, ${s}%, ${l}%)`;

export function coverTheme({ h, s }) {
  const aurora = [hsl(h, s, 22), hsl(h + 35, s, 18), hsl(h - 35, s, 16)];
  return {
    name:"Carátula", icon:"◐",
    bg:Array(6).fill(hsl(h, Math.min(s, 40), 5)),
    aurora:Array.from({ length:6 }, (_, i) => [aurora[i % 3], aurora[(i + 1) % 3], aurora[(i + 2) % 3]]),
    accent:hsl(h, s, 68),
    vizColor:(v) => `hsla(${h}, ${s}%, 65%, ${0.08 + v * 0.85})`,
  };
}

// Paletas para la escena: [color 1, color 2, fondo, texto, resalte]
export const coverPalettes = ({ h, s }) => [0, 40].map(shift =>
  [hsl(h + shift, s, 48), hsl(h + shift - 50, s, 35), hsl(h + shift, s, 6), "#ffffff", hsl(h + shift, s, 80)]);
