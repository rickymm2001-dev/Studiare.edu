// Carga una vez al montar, y de nuevo con retry. Descarta la respuesta de una carga que ya no es la vigente.
// El resultado es cargando, listo o error (la carga lanzó). Los fallos que la carga reporta como valor los
// interpreta cada pantalla. Cambiar la carga o pedir retry vuelve a cargando sin tocar el estado en el efecto
import { useCallback, useEffect, useState } from 'react';

export type Loaded<T> =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T };

interface Done<T> {
  load: () => Promise<T>;
  attempt: number;
  outcome: Loaded<T>;
}

export function useLoaded<T>(load: () => Promise<T>): { state: Loaded<T>; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState<Done<T> | null>(null);

  useEffect(() => {
    let stopped = false;
    load().then(
      (value) => {
        if (!stopped) setDone({ load, attempt, outcome: { status: 'ready', value } });
      },
      () => {
        if (!stopped) setDone({ load, attempt, outcome: { status: 'error' } });
      },
    );
    return () => {
      stopped = true;
    };
  }, [load, attempt]);

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);
  const state: Loaded<T> =
    done !== null && done.load === load && done.attempt === attempt
      ? done.outcome
      : { status: 'loading' };
  return { state, retry };
}
