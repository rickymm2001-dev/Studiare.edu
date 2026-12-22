// En qué va el video nuevo de una clase, para el panel del instructor. Pregunta al abrir la clase y, mientras algo siga
// en camino, vuelve a preguntar cada tanto. Cada pregunta también es la que hace el cambio en el servidor cuando Bunny ya
// terminó, así que cerrar la página no rompe nada. La clase sigue con su video anterior hasta que alguien vuelva a abrirla
import { useCallback, useEffect, useRef, useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { VideoStatusResult, VideoSwap } from '@/data/video/videoStatus';

/** Cada cuánto se vuelve a preguntar mientras Bunny procesa */
export const SWAP_POLL_MS = 20_000;

const FAILED: VideoStatusResult = { ok: false, reason: 'failed' };

/**
 * Si el servidor ya sabe cambiar un video sin tocar la clase hasta que el nuevo esté listo. checking es que todavía no
 * contesta. Cuando contesta bien hay función y migración, porque la respuesta sale de la lista de subidas de la base. En
 * un servidor sin eso una subida le quita a la clase el video que tiene, así que sin un yes no se sube nada
 */
export type SwapReady = 'checking' | 'yes' | 'no';

export type SwapAction =
  | {
      action: 'confirm' | 'cancel' | 'restore' | 'youtube';
      part: number;
      /** La subida que se vio en pantalla */
      job: string;
    }
  /** La subida que esta página acaba de cortar */
  | { action: 'cancel'; part: number; videoId: string };

/** Lo que se veía ya no es lo que hay. Se vuelve a preguntar para enseñar lo de ahora */
const STALE: readonly string[] = ['conflict', 'previous_gone', 'no_duration'];

export function useVideoSwap(options: {
  api: InstructorApi;
  lessonId: string;
  /** La clase está desplegada. Plegada no se pregunta */
  active: boolean;
  /** Los números de video que la clase ya muestra desde Bunny */
  onBunny: readonly number[];
  /** Cambió el video que se ve en alguna parte */
  onSwapped: () => void;
}): {
  parts: VideoSwap[];
  ready: SwapReady;
  /** La última pregunta falló. null es que contestó bien */
  failure: Extract<VideoStatusResult, { ok: false }>['reason'] | null;
  run: (action?: SwapAction) => Promise<VideoStatusResult>;
} {
  const { api, lessonId, active } = options;
  const [parts, setParts] = useState<VideoSwap[]>([]);
  const [failure, setFailure] = useState<
    Extract<VideoStatusResult, { ok: false }>['reason'] | null
  >(null);
  const [ready, setReady] = useState<SwapReady>('checking');
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Lo último que se supo de cada parte, para notar cuándo cambió el video que se ve
  const known = useRef(new Map<number, VideoSwap>());

  const accept = useCallback((result: VideoStatusResult): void => {
    if (!alive.current) return;
    if (!result.ok) {
      setFailure(result.reason);
      // Una respuesta buena ya lo demostró. Que otra se caiga después no lo cambia
      setReady((before) => (before === 'yes' ? before : 'no'));
      return;
    }
    const swapped = result.parts.some((now) => {
      const before = known.current.get(now.part);
      // Regresar puede dejar el mismo estado, porque el estado es el de la última subida y no el de la que se ve
      if (
        before &&
        (before.canRestore !== now.canRestore || before.canYoutube !== now.canYoutube)
      ) {
        return true;
      }
      if (before?.state === now.state) return false;
      if (now.state === 'live') {
        return before !== undefined || !latest.current.onBunny.includes(now.part);
      }
      return now.state === 'reverted' && before?.state === 'live';
    });
    known.current = new Map(result.parts.map((now) => [now.part, now]));
    setFailure(null);
    setReady('yes');
    setParts(result.parts);
    if (swapped) latest.current.onSwapped();
  }, []);
  const ask = useCallback(
    (action?: SwapAction): Promise<VideoStatusResult> =>
      api.lessonVideoStatus(action ? { lessonId, ...action } : { lessonId }).catch(() => FAILED),
    [api, lessonId],
  );
  const run = useCallback(
    async (action?: SwapAction): Promise<VideoStatusResult> => {
      const result = await ask(action);
      accept(action && !result.ok && STALE.includes(result.reason) ? await ask() : result);
      return result;
    },
    [ask, accept],
  );

  useEffect(() => {
    if (active) void ask().then(accept);
  }, [active, ask, accept]);

  const moving = parts.some(({ state }) => state === 'waiting' || state === 'processing');
  useEffect(() => {
    if (!active || !moving) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void run();
    }, SWAP_POLL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [active, moving, run]);

  return { parts, ready, failure, run };
}
