// Marcas de estudio para la racha de pregrado, guardadas solo en este dispositivo. Cada vez que el alumno ve una
// clase de verdad (reproducción continua, no saltos) o envía un cuestionario, se agrega una marca con el momento. La
// lista solo crece. Nunca se edita ni se borra una marca. El día de cada marca se calcula al leer, con la zona del
// alumno, igual que el día de los repasos.
//
// Tres fuentes, que se suman
// - Las marcas de aquí, por cuenta. Las pone el reproductor al juntar MIN_LESSON_SECONDS de reproducción continua y
//   el cuestionario al enviarse
// - El avance que guarda el servidor (my_lesson_progress), que trae el último aviso de cada clase. Progreso lo copia
//   aquí como marca, para que lo visto en otro dispositivo cuente y para que el día no se pierda cuando ese último
//   aviso se mueva a otro día
// - El último resultado de cada cuestionario que ya guardaba este dispositivo (localQuizScores), que vale por los
//   cuestionarios enviados antes de que existieran las marcas. Solo cuentan los de la misma cuenta
//
// No es un registro oficial de nada. Se pierde al limpiar el navegador, no sale del dispositivo y no cuenta para
// devoluciones ni para el panel del instructor
import { useEffect, useMemo, useState } from 'react';
import { studySignalsByDay, type StudyMark, type StudySignals } from '@/engines/streak';
import { quizScoreTimes } from '../quiz/localQuizScores';

const KEY = 'studiare.estudio.marcas.v1';
const EVENT = 'studiare:estudio';

export type StudyMarkKind = StudyMark['kind'];

/** Segundos de reproducción continua para que una clase cuente como vista ese día */
export const MIN_LESSON_SECONDS = 60;
/** Dos marcas del mismo tipo a menos de esto son la misma. Así repetir no llena el almacenamiento */
export const SAME_MARK_MS = 10 * 60 * 1000;

type Store = Record<string, StudyMark[]>;

const isMark = (value: unknown): value is StudyMark => {
  if (value === null || typeof value !== 'object') return false;
  const { kind, at } = value as { kind?: unknown; at?: unknown };
  return (kind === 'lesson' || kind === 'quiz') && typeof at === 'number' && Number.isFinite(at);
};

function read(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const store: Store = {};
    for (const [viewerId, marks] of Object.entries(parsed)) {
      if (Array.isArray(marks)) store[viewerId] = marks.filter(isMark);
    }
    return store;
  } catch {
    return {};
  }
}

/** Las marcas de una cuenta en este dispositivo, en el orden en que se agregaron */
export function readStudyMarks(viewerId: string): StudyMark[] {
  if (viewerId === '') return [];
  return read()[viewerId] ?? [];
}

/**
 * Agrega varias marcas en una sola escritura y devuelve cuántas entraron. No entra la que no tiene un momento
 * válido ni la que ya tiene otra del mismo tipo a pocos minutos. Sin cuenta o sin almacenamiento no entra ninguna.
 * Lo ya guardado no se toca
 */
export function recordStudyMarks(viewerId: string, incoming: readonly StudyMark[]): number {
  if (viewerId === '' || incoming.length === 0) return 0;
  let added = 0;
  try {
    const store = read();
    const marks = [...(store[viewerId] ?? [])];
    for (const { kind, at } of incoming) {
      if (!Number.isFinite(at)) continue;
      if (marks.some((mark) => mark.kind === kind && Math.abs(mark.at - at) < SAME_MARK_MS)) {
        continue;
      }
      marks.push({ kind, at });
      added += 1;
    }
    if (added === 0) return 0;
    store[viewerId] = marks;
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Sin almacenamiento no se recuerda, y la clase y el cuestionario funcionan igual
    return 0;
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
  return added;
}

/**
 * Agrega una marca. Devuelve false si no se agregó, porque no hay cuenta, porque ya hay una del mismo tipo a
 * pocos minutos de ese momento o porque no hay almacenamiento
 */
export function recordStudyMark(
  viewerId: string,
  kind: StudyMarkKind,
  at: number = Date.now(),
): boolean {
  return recordStudyMarks(viewerId, [{ kind, at }]) === 1;
}

/** Clases vistas y cuestionarios enviados por día de estudio, con todo lo que sabe este dispositivo */
export function readStudyDays(viewerId: string, timeZone: string): Record<string, StudySignals> {
  if (viewerId === '') return {};
  const legacyQuizzes: StudyMark[] = quizScoreTimes(viewerId).map((at) => ({ kind: 'quiz', at }));
  return studySignalsByDay([...readStudyMarks(viewerId), ...legacyQuizzes], timeZone);
}

/** Lo mismo, y se vuelve a leer cuando se agrega una marca, aquí o en otra pestaña */
export function useStudyDays(viewerId: string, timeZone: string): Record<string, StudySignals> {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const update = () => {
      setVersion((current) => current + 1);
    };
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return useMemo(
    () => readStudyDays(viewerId, timeZone),
    // version no se lee, solo obliga a volver a leer lo guardado
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version marca que lo guardado cambió
    [viewerId, timeZone, version],
  );
}
