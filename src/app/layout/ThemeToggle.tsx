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

/** slate es la barra pizarra del ENARM y light la barra clara de pregrado */
export function ThemeToggle({ tone = 'slate' }: { tone?: 'slate' | 'light' }) {
  const theme = usePreferences((state) => state.theme);
  const setTheme = usePreferences((state) => state.setTheme);
  const current = resolveTheme(theme, useSystemPrefersDark());
  const next = current === 'dark' ? 'light' : 'dark';
  const label = next === 'dark' ? t.theme.toDark : t.theme.toLight;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        setTheme(next);
      }}
      className={
        tone === 'light'
          ? 'grid size-10 shrink-0 place-items-center rounded-full bg-muted text-topbar-fg transition-colors hover:bg-line'
          : 'grid size-10 shrink-0 place-items-center rounded-full bg-white/12 text-slate-fg transition-colors hover:bg-white/20'
      }
    >
      {current === 'dark' ? (
        <Sun aria-hidden className="size-5" />
      ) : (
        <Moon aria-hidden className="size-5" />
      )}
    </button>
  );
}
