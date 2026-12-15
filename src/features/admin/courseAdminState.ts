// Estado y lecturas del panel de cursos (D2). Textos, la carga con estado y su reintento, y la nota de una
// acción. Los componentes que los usan viven en CourseAdminShared.tsx
import { useEffect, useRef, useState } from 'react';
import type { CourseAdminFailure, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { panelsLaneText } from '@/i18n/lanes/panels';

export const text = panelsLaneText.courseAdmin;

export interface Failure {
  reason: CourseAdminFailure;
  message?: string | undefined;
}

export type LoadState<T> =
  { status: 'loading' } | { status: 'failed'; failure: Failure } | { status: 'ready'; value: T };

/** El texto de una falla. Un dato inválido trae el de la base, que ya viene en español */
export function failureText(failure: Failure): string {
  if (failure.reason === 'invalid' && failure.message) return failure.message;
  return text.failed[failure.reason];
}

export function failureOf(result: Extract<CourseAdminResult<unknown>, { ok: false }>): Failure {
  return { reason: result.reason, message: result.message };
}

/**
 * Lee con load cada vez que cambia key o se pide recargar. reload deja la lectura en Cargando. Si algo nuevo
 * llega antes de que termine la lectura anterior, la anterior se descarta. refresh lee otra vez sin quitar de la pantalla
 * lo que ya estaba, para después de guardar, y si falla deja lo anterior
 */
export function useCourseAdminLoad<T>(
  load: () => Promise<CourseAdminResult<T>>,
  key: string,
): { state: LoadState<T>; reload: () => void; refresh: () => void } {
  const [state, setState] = useState<LoadState<T>>({ status: 'loading' });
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
      if (stopped || (keep && !result.ok)) return;
      setState(
        result.ok
          ? { status: 'ready', value: result.value }
          : { status: 'failed', failure: failureOf(result) },
      );
    });
    return () => {
      stopped = true;
    };
  }, [key, tick]);
  return {
    state,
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

/** Estado de una acción con su texto de éxito o de falla, para anunciarlo */
export function useActionNote() {
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  return { note, setNote };
}
