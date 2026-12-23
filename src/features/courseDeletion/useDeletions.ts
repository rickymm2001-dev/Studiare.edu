// La lectura de las solicitudes y los cursos eliminados, y el texto de cada falla. Con la bandera apagada no pide nada
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeletionFailure, DeletionResult } from '@/data/courses/deletion/types';
import { courseDeletionText as text } from '@/i18n/lanes/courseDeletion';

export type DeletionState<T> =
  /** Bandera apagada, o el servidor todavía no tiene estas funciones. No se pinta nada */
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; value: T };

export function deletionFailureText(failure: { reason: DeletionFailure; hint?: string }): string {
  return text.hints[failure.hint ?? ''] ?? text.failed[failure.reason];
}

/** Volver a leer no suelta lo que ya estaba. Si falla, se queda lo anterior */
export function useDeletions<T>(
  enabled: boolean,
  load: () => Promise<DeletionResult<T>>,
  key = '',
): { state: DeletionState<T>; settled: boolean; reload: () => void } {
  const [state, setState] = useState<DeletionState<T>>({ status: enabled ? 'loading' : 'off' });
  // Si ya contestó la primera vez. Quien filtra con esto espera solo esa vez, no en cada reintento
  const [settled, setSettled] = useState(false);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    void loadRef.current().then((result) => {
      if (stopped) return;
      setSettled(true);
      setState((before) => {
        if (result.ok) return { status: 'ready', value: result.value };
        if (before.status === 'ready') return before;
        return result.reason === 'unavailable'
          ? { status: 'off' }
          : { status: 'failed', message: deletionFailureText(result) };
      });
    });
    return () => {
      stopped = true;
    };
  }, [enabled, tick, key]);
  const reload = useCallback(() => {
    setState((before) => (before.status === 'failed' ? { status: 'loading' } : before));
    setTick((value) => value + 1);
  }, []);
  return enabled ? { state, settled, reload } : { state: { status: 'off' }, settled: true, reload };
}
