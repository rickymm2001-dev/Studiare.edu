// Miniatura de la app en claro, en oscuro o mitad y mitad, para elegir el tema viéndolo. Los colores van escritos porque cada
// miniatura muestra su tema aunque la pantalla esté en el otro. Son los de tokens.css
import type { ThemePreference } from '@/ui/theme';

const LIGHT = {
  canvas: '#f7f9fb',
  menu: '#02275e',
  item: '#a9c1e2',
  card: '#ffffff',
  line: '#e3e8ee',
  title: '#01337a',
  text: '#c5ced7',
  mark: '#0e90da',
};
const DARK: typeof LIGHT = {
  canvas: '#0f1419',
  menu: '#021a40',
  item: '#a9c1e2',
  card: '#171d24',
  line: '#2d3741',
  title: '#c9d6ea',
  text: '#4b5762',
  mark: '#7cc2ee',
};

function Mini({ colors }: { colors: typeof LIGHT }) {
  return (
    <>
      <path fill={colors.canvas} d="M0 0H160V92H0z" />
      <path fill={colors.menu} d="M0 0H34V92H0z" />
      <g fill={colors.item}>
        <rect x="8" y="14" width="18" height="3" rx="1.5" />
        <rect x="8" y="25" width="13" height="3" rx="1.5" />
        <rect x="8" y="36" width="16" height="3" rx="1.5" />
      </g>
      <rect x="44" y="11" width="42" height="5" rx="2.5" fill={colors.title} />
      <g fill={colors.card} stroke={colors.line}>
        <rect x="44.5" y="24.5" width="63" height="57" rx="6" />
        <rect x="114.5" y="24.5" width="37" height="57" rx="6" />
      </g>
      <g fill={colors.text}>
        <rect x="52" y="34" width="40" height="3" rx="1.5" />
        <rect x="52" y="42" width="47" height="3" rx="1.5" />
        <rect x="52" y="50" width="32" height="3" rx="1.5" />
        <rect x="121" y="34" width="22" height="3" rx="1.5" />
        <rect x="121" y="42" width="16" height="3" rx="1.5" />
      </g>
      <rect x="52" y="66" width="28" height="7" rx="3.5" fill={colors.mark} />
    </>
  );
}

export function ThemePreview({ theme }: { theme: ThemePreference }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 160 92"
      preserveAspectRatio="xMinYMid slice"
      className="block h-18 w-full sm:h-23"
    >
      <Mini colors={theme === 'dark' ? DARK : LIGHT} />
      {/* El svg de adentro recorta solo, así que la mitad derecha queda en oscuro */}
      {theme === 'system' ? (
        <svg x="80" width="80" height="92" viewBox="80 0 80 92">
          <Mini colors={DARK} />
        </svg>
      ) : null}
    </svg>
  );
}
