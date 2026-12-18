// La lectura de una herramienta de la apertura con su estado. Como usePeopleLoad, pero con las fallas de estas
// herramientas. Al cambiar la llave deja en pantalla lo que ya estaba hasta que llega lo nuevo, para que la lista no
// parpadee al cambiar de página. reload vuelve a Cargando, para el botón de reintentar
import { useEffect, useRef, useState } from 'react';
import type { OpeningFailure, OpeningResult } from '@/data/admin/openingTools';

export type OpeningLoad<T> =
  | { status: 'loading' }
  | { status: 'failed'; reason: OpeningFailure }
  | { status: 'ready'; value: T };

export function useOpeningLoad<T>(
  load: () => Promise<OpeningResult<T>>,
  key: string,
  /** Se llama con cada respuesta, también con las que fallan */
  onResult?: (result: OpeningResult<T>) => void,
): { state: OpeningLoad<T>; busy: boolean; reload: () => void } {
  const [state, setState] = useState<OpeningLoad<T>>({ status: 'loading' });
  const [settled, setSettled] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  const resultRef = useRef(onResult);
  useEffect(() => {
    loadRef.current = load;
    resultRef.current = onResult;
  });
  useEffect(() => {
    let stopped = false;
    void loadRef.current().then((result) => {
      if (stopped) return;
      setSettled(key);
      setState(
        result.ok
          ? { status: 'ready', value: result.value }
          : { status: 'failed', reason: result.reason },
      );
      resultRef.current?.(result);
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
  };
}
