// El cielo de la portada en modo oscuro. Dos capas de estrellas quietas que solo cambian de brillo, detrás de toda la
// página y fijas a la pantalla, así con pocas alcanza. En claro no se pinta nada. El acomodo sale de una semilla, para que
// sea siempre el mismo
import type { CSSProperties } from 'react';
import { useIsDark } from './hooks';

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** Las estrellas de una capa como sombras de un solo punto. Las grandes son pocas */
function starField(seed: number, count: number): string {
  const random = seeded(seed);
  return Array.from({ length: count }, () => {
    const x = (random() * 100).toFixed(2);
    const y = (random() * 100).toFixed(2);
    const spread = random() > 0.86 ? 0.5 : random() > 0.5 ? 0 : -0.15;
    const color = random() > 0.68 ? 'var(--po-star-2)' : 'var(--po-star)';
    return `${x}vw ${y}vh 0 ${String(spread)}px ${color}`;
  }).join(', ');
}

const LAYERS: readonly CSSProperties[] = [
  { boxShadow: starField(7919, 70) },
  { boxShadow: starField(15485, 45) },
];

export function NightSky() {
  if (!useIsDark()) return null;
  return (
    <div className="po-sky" aria-hidden data-night-sky="">
      {LAYERS.map((style, index) => (
        <span key={index} className="po-sky__layer" style={style} />
      ))}
    </div>
  );
}
