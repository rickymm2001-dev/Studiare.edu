// Estado y lecturas del panel del instructor (D1). Textos, la carga con estado y su reintento, y el texto de una falla
// con el hint de la base traducido. Los componentes viven en InstructorShared.tsx
import { useEffect, useRef, useState } from 'react';
import type { InstructorFailure, InstructorResult } from '@/data/instructor/instructorApi';
import { panelsLaneText } from '@/i18n/lanes/panels';

export const text = panelsLaneText.instructor;

export interface Failure {
  reason: InstructorFailure;
  hint?: string | undefined;
}

export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'failed'; failure: Failure }
  /** stale es que se volvió a leer y falló. Se queda lo último que se leyó */
  | { status: 'ready'; value: T; stale?: Failure };

/** El texto de una falla. Un dato inválido usa el texto de su hint, y si no lo conoce, el general */
export function failureText(failure: Failure): string {
  if (failure.hint && text.hints[failure.hint]) return text.hints[failure.hint] as string;
  return text.failed[failure.reason];
}

export function failureOf(result: Extract<InstructorResult<unknown>, { ok: false }>): Failure {
  return { reason: result.reason, hint: result.hint };
}

/**
 * Lee con load cada vez que cambia key o se pide recargar. Lo que llega tarde de una lectura vieja se descarta. Volver a
 * leer no suelta la pantalla, y si falla tampoco, para no perder lo tecleado ni cortar un video que sube
 */
export function useInstructorLoad<T>(
  load: () => Promise<InstructorResult<T>>,
  key: string,
): { state: LoadState<T>; reload: () => void } {
  const [state, setState] = useState<LoadState<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  const shownKey = useRef<string | null>(null);
  useEffect(() => {
    loadRef.current = load;
  });
  useEffect(() => {
    let stopped = false;
    void loadRef
      .current()
      .then((result) => {
        if (stopped) return;
        if (result.ok) {
          shownKey.current = key;
          setState({ status: 'ready', value: result.value });
          return;
        }
        const failure = failureOf(result);
        const same = shownKey.current === key;
        setState((before) =>
          same && before.status === 'ready'
            ? { ...before, stale: failure }
            : { status: 'failed', failure },
        );
      })
      .catch(() => {
        // Una lectura que lanza no deja la pantalla en Cargando para siempre. Lo ya mostrado se queda
        if (stopped) return;
        const failure: Failure = { reason: 'network' };
        setState((before) =>
          before.status === 'ready' ? { ...before, stale: failure } : { status: 'failed', failure },
        );
      });
    return () => {
      stopped = true;
    };
  }, [key, tick]);
  return {
    state,
    reload: () => {
      setState((before) => (before.status === 'ready' ? before : { status: 'loading' }));
      setTick((value) => value + 1);
    },
  };
}

export function useActionNote() {
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  return { note, setNote };
}

/** Minutos tecleados a segundos. Vacío es sin dato. null es que lo tecleado no vale */
export function minutesToSeconds(raw: string, max: number): number | null | 'empty' {
  const clean = raw.trim();
  if (clean === '') return 'empty';
  if (!/^\d{1,4}$/.test(clean)) return null;
  const minutes = Number(clean);
  return minutes >= 1 && minutes <= max ? minutes * 60 : null;
}

export const secondsToMinutes = (seconds: number | null): string =>
  seconds === null ? '' : String(Math.round(seconds / 60));

type Note = { kind: 'ok' | 'error'; text: string } | null;

/** Anuncia el resultado de una acción. true si salió bien */
export function report(
  setNote: (note: Note) => void,
  result: InstructorResult<unknown>,
  okText: string,
): boolean {
  if (result.ok) {
    setNote({ kind: 'ok', text: okText });
    return true;
  }
  setNote({ kind: 'error', text: failureText(failureOf(result)) });
  return false;
}

/** Mueve un elemento de una lista a otra posición y devuelve los ids en el orden nuevo. null si no se puede */
export function moved(ids: readonly string[], from: number, by: -1 | 1): string[] | null {
  const to = from + by;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  const [item] = next.splice(from, 1);
  if (item === undefined) return null;
  next.splice(to, 0, item);
  return next;
}

/** Lleva un elemento a cualquier posición de la lista y devuelve los ids en el orden nuevo. null si no cambia nada */
export function movedTo(ids: readonly string[], from: number, to: number): string[] | null {
  if (!Number.isInteger(from) || !Number.isInteger(to)) return null;
  if (from < 0 || from >= ids.length || to < 0 || to >= ids.length || from === to) return null;
  const next = [...ids];
  const [item] = next.splice(from, 1);
  if (item === undefined) return null;
  next.splice(to, 0, item);
  return next;
}
