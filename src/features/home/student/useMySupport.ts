// El seguimiento de los cursos del alumno, para la sesión semanal en vivo en Inicio. Es un extra de la pantalla, así que
// mientras carga, sin cuenta, con la bandera apagada o si falla, no hay nada que mostrar ni aviso que dar
import { useCallback } from 'react';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { MySubjectSupport, MySupportResult } from '@/data/catalog/courseSupport';
import { useLoaded } from '@/features/store/useLoaded';
import { defaultCourseSupportApi } from '@/features/support/api';

export type LoadMySupport = () => Promise<MySupportResult>;

const loadDefault: LoadMySupport = () => defaultCourseSupportApi.loadMine();
const NONE: readonly MySubjectSupport[] = [];
const OFF: MySupportResult = { ok: false, reason: 'failed' };

export function useMySupport(
  load: LoadMySupport = loadDefault,
  enabled = isFeatureEnabled('courseSupport'),
): readonly MySubjectSupport[] {
  const read = useCallback(() => (enabled ? load() : Promise.resolve(OFF)), [enabled, load]);
  const { state } = useLoaded(read);
  return state.status === 'ready' && state.value.ok ? state.value.subjects : NONE;
}
