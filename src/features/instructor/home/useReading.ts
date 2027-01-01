// Cada lectura de Resumen por su lado, con la carga del panel del instructor. Así la misma lectura sirve para dos tarjetas
// sin pedirla dos veces, y una que falla no se lleva a las demás
import { SERVER_UPDATE_NEEDED, type InstructorResult } from '@/data/instructor/instructorApi';
import type { HomeResult } from '@/features/shared/panels/HomeCard';
import { useInstructorLoad } from '../instructorState';

/** missing es que el servidor todavía no tiene la función. No es una falla y no se reintenta */
export type ReadingState<T> =
  { status: 'loading' | 'failed' | 'missing' } | { status: 'ready'; value: T };

export interface Reading<T> {
  state: ReadingState<T>;
  retry: () => void;
}

/** Sin load no se pide nada y la lectura queda como missing */
export function useReading<T>(
  load: (() => Promise<HomeResult<T>>) | undefined,
  version: number,
): Reading<T> {
  const { state, reload } = useInstructorLoad<T>(async (): Promise<InstructorResult<T>> => {
    const result = load ? await load() : { ok: false as const, missing: true };
    if (result.ok) return result;
    return result.missing
      ? { ok: false, reason: 'unknown', hint: SERVER_UPDATE_NEEDED }
      : { ok: false, reason: 'unknown' };
  }, String(version));
  if (state.status !== 'failed') return { state, retry: reload };
  const missing = state.failure.hint === SERVER_UPDATE_NEEDED;
  return { state: { status: missing ? 'missing' : 'failed' }, retry: reload };
}
