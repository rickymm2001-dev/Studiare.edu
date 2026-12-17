// El seguimiento del curso de la clase, para mandar dudas al instructor por WhatsApp. null si la bandera courseSupport
// está apagada, si el alumno no tiene nada de esa materia o si la base no da el número
import { useCallback } from 'react';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { CourseSupportApi, MySubjectSupport } from '@/data/catalog/courseSupport';
import { defaultCourseSupportApi } from '@/features/support/api';
import { useLoaded } from '@/features/store/useLoaded';

export type LessonSupportApi = Pick<CourseSupportApi, 'loadMine'>;

export interface LessonSupportOptions {
  enabled?: boolean;
  api?: LessonSupportApi;
}

const OFF = { ok: false as const, reason: 'failed' as const };

export function useLessonSupport(
  subjectSlug: string,
  {
    enabled = isFeatureEnabled('courseSupport'),
    api = defaultCourseSupportApi,
  }: LessonSupportOptions = {},
): MySubjectSupport | null {
  const load = useCallback(() => (enabled ? api.loadMine() : Promise.resolve(OFF)), [enabled, api]);
  const { state } = useLoaded(load);
  if (state.status !== 'ready' || !state.value.ok) return null;
  return state.value.subjects.find((subject) => subject.subjectSlug === subjectSlug) ?? null;
}
