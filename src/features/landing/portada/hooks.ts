// Ganchos que comparten las secciones de la portada. Todos respetan reducir movimiento, el del sistema y el interruptor de
// Apariencia, y funcionan sin IntersectionObserver ni matchMedia, como en jsdom. useReveal y useActiveSection son los de
// siempre, que también usa la portada del ENARM
import { useCallback, useEffect, useState, type RefObject } from 'react';
import { usePreferences } from '@/app/preferences';
import { accessLaneText } from '@/i18n/lanes/access';
import { resolveTheme } from '@/ui/theme';
import { reducedMotion } from '../useReveal';

export { reducedMotion, useActiveSection, useReveal } from '../useReveal';

/** Si se cumple una media query, y avisa cuando cambia */
export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    const update = () => {
      setMatches(media.matches);
    };
    update();
    media.addEventListener('change', update);
    return () => {
      media.removeEventListener('change', update);
    };
  }, [query]);
  return matches;
}

/** Si la página se ve en oscuro. Sirve para pedir una sola captura, la del modo que se ve */
export function useIsDark(): boolean {
  const theme = usePreferences((state) => state.theme);
  return resolveTheme(theme, useMedia('(prefers-color-scheme: dark)')) === 'dark';
}

/** Si la página ya bajó más de offset pixeles. La barra se encoge con esto */
export function useScrolled(offset = 10): boolean {
  const [scrolled, setScrolled] = useState(() => window.scrollY > offset);
  useEffect(() => {
    const update = () => {
      setScrolled(window.scrollY > offset);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
    };
  }, [offset]);
  return scrolled;
}

/** Si la pieza está a la vista. Lo que se mueve solo se detiene fuera de pantalla. Sin observador siempre dice que sí */
export function useOnScreen(ref: RefObject<HTMLElement | null>, threshold = 0.2): boolean {
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setVisible(entry.isIntersecting);
      },
      { threshold },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [ref, threshold]);
  return visible;
}

/**
 * El paso de un carrusel o de unas pestañas que pasan solas. Con running avanza cada interval milisegundos y vuelve a
 * empezar al final. Con reducir movimiento nunca avanza solo. Elegir un paso a mano reinicia la espera
 */
export function useAutoStep(
  count: number,
  { interval, running }: { interval: number; running: boolean },
): { step: number; go: (step: number) => void } {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!running || count < 2 || reducedMotion()) return;
    const timer = window.setTimeout(() => {
      setStep((current) => (current + 1) % count);
    }, interval);
    return () => {
      window.clearTimeout(timer);
    };
  }, [count, interval, running, step]);
  const go = useCallback(
    (next: number) => {
      if (count > 0) setStep(((next % count) + count) % count);
    },
    [count],
  );
  return { step, go };
}

const COUNT_MS = 1100;

/**
 * Una cifra que sube hasta su valor la primera vez que asoma. Empieza en el valor final y solo cuenta si active pasa a
 * verdadero con el movimiento permitido, así sin JavaScript, con reducir movimiento o en una prueba siempre se lee bien
 */
export function useCountUp(target: number, active: boolean): number {
  const [progress, setProgress] = useState(1);
  useEffect(() => {
    if (!active || reducedMotion() || typeof window.requestAnimationFrame !== 'function') return;
    let frame = 0;
    let start = 0;
    const tick = (now: number) => {
      if (start === 0) start = now;
      const elapsed = Math.min((now - start) / COUNT_MS, 1);
      setProgress(1 - (1 - elapsed) ** 4);
      if (elapsed < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
      setProgress(1);
    };
  }, [active]);
  return Math.round(target * progress);
}

/** A dónde lleva Entrar. En /portada puede haber sesión, y ahí lleva a Inicio y no a la pantalla de contraseña */
export function useSignInPath(): string {
  return usePreferences((state) =>
    state.sessionUserId === null ? accessLaneText.paths.signIn : '/',
  );
}
