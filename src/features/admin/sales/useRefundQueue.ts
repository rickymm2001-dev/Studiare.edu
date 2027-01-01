// Las solicitudes de devolución y los cobros por revisar, leídos una vez para todo Ventas. Por resolver, Devoluciones y la
// cuenta de la pestaña salen de la misma lectura. Después de resolver algo se lee otra vez sin quitar lo que se ve, para no
// perder una nota a medio escribir. Mientras llega nada se puede volver a oprimir, y si esa lectura falla se dice, porque
// la lista de antes ya no es cierta
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MoneyIncident, RefundQueueRow } from '@/data/admin/courseRefundsAdmin';
import type { CourseRefundsApi } from './refundsApi';

export type QueueState =
  | { status: 'loading' }
  | { status: 'failed'; forbidden: boolean }
  | { status: 'ready'; rows: RefundQueueRow[]; incidents: MoneyIncident[] };

export interface RefundQueue {
  state: QueueState;
  /** Algo se resolvió y falta leer cómo quedó la lista */
  settling: boolean;
  /** Otra vez desde cero, después de una falla */
  retry: () => void;
  /** Algo se resolvió. Lee sin quitar la lista y avisa al panel para que cuente de nuevo */
  changed: () => void;
  /** Lee otra vez por si llegó algo. Si falla se queda lo que había */
  refresh: () => void;
  api: CourseRefundsApi;
}

type Mode = 'first' | 'changed' | 'refresh';

async function read(api: CourseRefundsApi): Promise<QueueState> {
  try {
    const [queue, incidents] = await Promise.all([api.loadQueue(), api.loadIncidents()]);
    if (queue.ok && incidents.ok)
      return { status: 'ready', rows: queue.value, incidents: incidents.value };
    return {
      status: 'failed',
      forbidden:
        (!queue.ok && queue.reason === 'forbidden') ||
        (!incidents.ok && incidents.reason === 'forbidden'),
    };
  } catch {
    return { status: 'failed', forbidden: false };
  }
}

export function useRefundQueue(api: CourseRefundsApi, onChanged?: () => void): RefundQueue {
  const [state, setState] = useState<QueueState>({ status: 'loading' });
  const [settling, setSettling] = useState(false);
  const [tick, setTick] = useState(0);
  const mode = useRef<Mode>('first');
  const told = useRef(onChanged);
  useEffect(() => {
    told.current = onChanged;
  });
  useEffect(() => {
    let stopped = false;
    void read(api).then((next) => {
      if (stopped) return;
      const quiet = mode.current === 'refresh';
      mode.current = 'refresh';
      setSettling(false);
      setState((before) =>
        quiet && next.status === 'failed' && before.status === 'ready' ? before : next,
      );
    });
    return () => {
      stopped = true;
    };
  }, [api, tick]);
  const retry = useCallback(() => {
    mode.current = 'first';
    setState({ status: 'loading' });
    setTick((value) => value + 1);
  }, []);
  const changed = useCallback(() => {
    mode.current = 'changed';
    setSettling(true);
    setTick((value) => value + 1);
    told.current?.();
  }, []);
  const refresh = useCallback(() => {
    // Una lectura que todavía no llega después de un cambio manda sobre esta
    setTick((value) => value + 1);
  }, []);
  return { state, settling, retry, changed, refresh, api };
}
