// Las notas del seguimiento para la caja Tu carrito. Pide a la base el seguimiento público de cada materia que el carrito
// toca y arma la nota de cada una con lo que el alumno ya tiene. Apagado, o sin materias con seguimiento, da una lista
// vacía y no pide nada. Un fallo al leer deja la caja como si no hubiera seguimiento
import { useCallback, useMemo } from 'react';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { CourseSupportApi } from '@/data/catalog/courseSupport';
import type { ProductIndex } from '@/features/catalog/next/CourseScreenModel';
import { useLoaded } from '@/features/store/useLoaded';
import { defaultCourseSupportApi } from './api';
import { cartSubjects, cartSupportNote, type CartSupportNote } from './cartNote';
import { coversFromAccess } from './model';

export interface CartSupportOptions {
  ids: readonly string[];
  index: ProductIndex;
  access: readonly AccessEntry[];
  now: Date;
  enabled: boolean;
  api?: Pick<CourseSupportApi, 'loadPublic'>;
}

const EMPTY: readonly CartSupportNote[] = [];

export function useCartSupport({
  ids,
  index,
  access,
  now,
  enabled,
  api = defaultCourseSupportApi,
}: CartSupportOptions): readonly CartSupportNote[] {
  const subjects = useMemo(() => cartSubjects(ids, index), [ids, index]);
  const key = enabled ? subjects.map((subject) => subject.id).join(',') : '';
  const load = useCallback(async () => {
    const found = new Map<string, { threshold: number; hasLive: boolean }>();
    if (key === '') return found;
    await Promise.all(
      key.split(',').map(async (subjectId) => {
        const result = await api.loadPublic(subjectId);
        if (result.ok && result.support) {
          found.set(subjectId, {
            threshold: result.support.liveThresholdPct,
            hasLive: result.support.hasLive,
          });
        }
      }),
    );
    return found;
  }, [api, key]);
  const { state } = useLoaded(load);
  const nowMs = now.getTime();
  return useMemo(() => {
    if (state.status !== 'ready' || state.value.size === 0) return EMPTY;
    const owned = coversFromAccess(access, new Date(nowMs));
    return subjects.flatMap((subject) => {
      const support = state.value.get(subject.id);
      if (support === undefined) return [];
      const note = cartSupportNote(subject, ids, index, owned, support.threshold, support.hasLive);
      return note ? [note] : [];
    });
  }, [state, access, nowMs, subjects, ids, index]);
}
