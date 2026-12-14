// Botón de la barra superior que cambia entre modo claro y oscuro. La app empieza en claro, y lo que elige el
// alumno se guarda en este navegador, vale en todas las pantallas y se lleva a las otras pestañas. Apariencia
// sigue ofreciendo además Igual que el sistema. Con esa opción el botón cambia al contrario de lo que se ve
import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePreferences } from '@/app/preferences';
import { t } from '@/i18n/core';
import { resolveTheme } from '@/ui/theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function useSystemPrefersDark(): boolean {
  const [dark, setDark] = useState(
    () => typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(DARK_QUERY);
    const update = () => {
      setDark(media.matches);
    };
    media.addEventListener('change', update);
    return () => {
      media.removeEventListener('change', update);
    };
  }, []);
  return dark;
}

/**
 * slate es la barra pizarra del ENARM y light la barra clara de pregrado. Con caption el botón lleva su texto a la
 * vista debajo del icono, como en las pantallas de entrada, y ese texto es su nombre
 */
export function ThemeToggle({
  tone = 'slate',
  caption,
}: {
  tone?: 'slate' | 'light';
  caption?: { toDark: string; toLight: string };
}) {
  const theme = usePreferences((state) => state.theme);
  const setTheme = usePreferences((state) => state.setTheme);
  const current = resolveTheme(theme, useSystemPrefersDark());
  const next = current === 'dark' ? 'light' : 'dark';
  const label = next === 'dark' ? t.theme.toDark : t.theme.toLight;
  const dot =
    tone === 'light'
      ? 'grid size-10 shrink-0 place-items-center rounded-full bg-muted text-topbar-fg transition-colors'
      : 'grid size-10 shrink-0 place-items-center rounded-full bg-white/12 text-slate-fg transition-colors';
  const icon =
    current === 'dark' ? (
      <Sun aria-hidden className="size-5" />
    ) : (
      <Moon aria-hidden className="size-5" />
    );
  if (caption) {
    return (
      <button
        type="button"
        onClick={() => {
          setTheme(next);
        }}
        className="group flex flex-col items-center gap-[0.8625rem] rounded-lg text-[0.8125rem] leading-[1.4] text-fg"
      >
        <span className={`${dot} group-hover:bg-line`}>{icon}</span>
        {next === 'dark' ? caption.toDark : caption.toLight}
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        setTheme(next);
      }}
      className={`${dot} ${tone === 'light' ? 'hover:bg-line' : 'hover:bg-white/20'}`}
    >
      {icon}
    </button>
  );
}
