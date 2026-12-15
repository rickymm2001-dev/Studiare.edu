// La lectura de una parte de Personas con su estado. Al cambiar la llave, y con refresh, deja en pantalla lo que ya estaba
// hasta que llega lo nuevo, para que la tabla no parpadee. reload sí vuelve a Cargando, para el botón de reintentar
import { useEffect, useRef, useState } from 'react';
import type { PeopleFailure, PeopleResult } from '@/data/admin/people/peopleApi';

export type PeopleLoad<T> =
  | { status: 'loading' }
  | { status: 'failed'; reason: PeopleFailure }
  | { status: 'ready'; value: T };

export function usePeopleLoad<T>(
  load: () => Promise<PeopleResult<T>>,
  key: string,
): { state: PeopleLoad<T>; busy: boolean; reload: () => void; refresh: () => void } {
  const [state, setState] = useState<PeopleLoad<T>>({ status: 'loading' });
  const [settled, setSettled] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  const quiet = useRef(false);
  useEffect(() => {
    loadRef.current = load;
  });
  useEffect(() => {
    let stopped = false;
    const keep = quiet.current;
    quiet.current = false;
    void loadRef.current().then((result) => {
      if (stopped) return;
      setSettled(key);
      if (keep && !result.ok) return;
      setState(
        result.ok
          ? { status: 'ready', value: result.value }
          : { status: 'failed', reason: result.reason },
      );
    });
    return () => {
      stopped = true;
    };
  }, [key, tick]);
  return {
    state,
    busy: settled !== key,
    reload: () => {
      setState({ status: 'loading' });
      setTick((value) => value + 1);
    },
    refresh: () => {
      quiet.current = true;
      setTick((value) => value + 1);
    },
  };
}
