// El seguimiento del curso de la clase, para mandar dudas al instructor por WhatsApp. Distingue cuatro cosas que
// antes se veían igual, como si el curso no tuviera WhatsApp. Que todavía se está preguntando, que no se pudo
// preguntar (con su reintento), que el curso no lo tiene para este alumno, y que sí lo tiene. Con la bandera
// courseSupport apagada, o sin acceso a la clase, ni siquiera se pregunta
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

/**
 * - off es que no se pregunta, por la bandera o porque no hay acceso a la clase
 * - loading es que la respuesta todavía no llega
 * - error es que no se pudo preguntar, por la red o por el servidor. Se puede reintentar
 * - none es que el curso no tiene WhatsApp con el instructor para este alumno
 * - ready es que sí lo tiene
 */
export type LessonSupportStatus = 'off' | 'loading' | 'error' | 'none' | 'ready';

export interface LessonSupport {
  status: LessonSupportStatus;
  /** El seguimiento del curso. Solo con status ready */
  support: MySubjectSupport | null;
  retry: () => void;
}

const OFF = { ok: false as const, reason: 'failed' as const };

export function useLessonSupport(
  subjectSlug: string,
  {
    enabled = isFeatureEnabled('courseSupport'),
    api = defaultCourseSupportApi,
  }: LessonSupportOptions = {},
): LessonSupport {
  const load = useCallback(() => (enabled ? api.loadMine() : Promise.resolve(OFF)), [enabled, api]);
  const { state, retry } = useLoaded(load);
  const none = (status: Exclude<LessonSupportStatus, 'ready'>): LessonSupport => ({
    status,
    support: null,
    retry,
  });
  if (!enabled) return none('off');
  if (state.status === 'loading') return none('loading');
  if (state.status === 'error') return none('error');
  // Sin sesión o en otro dispositivo la página de la clase ya lo dice. Aquí solo es un fallo el de la red
  if (!state.value.ok) return none(state.value.reason === 'failed' ? 'error' : 'none');
  const support =
    state.value.subjects.find((subject) => subject.subjectSlug === subjectSlug) ?? null;
  return support ? { status: 'ready', support, retry } : none('none');
}
