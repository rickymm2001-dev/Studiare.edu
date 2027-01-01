// Cómo lee cada parte de Inicio. Cada una va por su lado, se vuelve a leer sin quitar lo que ya se veía y se puede
// reintentar sola
import { useCallback, useEffect, useState } from 'react';
import type { HomeResult } from '@/features/shared/panels/HomeCard';

export interface Reading<T> {
  /** null mientras llega la primera, o al reintentar una que falló */
  result: HomeResult<T> | null;
  retry: () => void;
}

/** Lee al montar y cada vez que cambia version. Lo que llega tarde se descarta. load no debe cambiar entre pintadas */
export function useReading<T>(load: () => Promise<HomeResult<T>>, version: number): Reading<T> {
  const [result, setResult] = useState<HomeResult<T> | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let stopped = false;
    void load()
      .catch((): HomeResult<T> => ({ ok: false }))
      .then((value) => {
        if (!stopped) setResult(value);
      });
    return () => {
      stopped = true;
    };
  }, [load, version, tick]);
  const retry = useCallback(() => {
    setResult(null);
    setTick((value) => value + 1);
  }, []);
  return { result, retry };
}

/** Falló de verdad. Un servidor que todavía no tiene la función no es una falla */
export const hasFailed = (result: HomeResult<unknown> | null): boolean =>
  result !== null && !result.ok && result.missing !== true;
