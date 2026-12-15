// Cómo va cada panel sin tener que abrirlo. Cada lectura va por su lado y llega cuando puede. La que falla no dice nada, y
// el panel se queda con su pista de siempre. Un panel pide contar de nuevo cuando algo suyo cambió
import { createContext, use, useCallback, useEffect, useState } from 'react';

export interface PanelStatus {
  status: string;
  /** Espera a alguien, así que se nota */
  alert?: boolean;
}

/** La lectura de cada panel, por su id. Contesta lo que se muestra, o null si no se pudo saber */
export type StatusReaders = Readonly<Record<string, () => Promise<PanelStatus | null>>>;

export function usePanelStatus(readers: StatusReaders): {
  lines: Readonly<Record<string, PanelStatus | null>>;
  recount: () => void;
} {
  const [lines, setLines] = useState<Record<string, PanelStatus | null>>({});
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let stopped = false;
    for (const [id, read] of Object.entries(readers)) {
      void read()
        .catch(() => null)
        .then((line) => {
          if (!stopped) setLines((before) => ({ ...before, [id]: line }));
        });
    }
    return () => {
      stopped = true;
    };
  }, [readers, tick]);
  const recount = useCallback(() => {
    setTick((value) => value + 1);
  }, []);
  return { lines, recount };
}

/** Lo llama un panel cuando algo se guardó o se resolvió, para que el tablero cuente de nuevo */
export const RecountContext = createContext<() => void>(() => undefined);

export const useRecount = (): (() => void) => use(RecountContext);
