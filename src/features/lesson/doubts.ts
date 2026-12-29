// Mis dudas (lámina 11 del PPT de vistas, 16 de diciembre de 2026). La carpeta donde el alumno junta las dudas que le
// salen en clase para mandarlas todas juntas a su instructor por WhatsApp. Viven solo en este dispositivo, por cuenta,
// como el último resultado de un cuestionario. Se pueden perder al limpiar el navegador, y la pantalla lo dice. Aquí no
// hay React salvo el gancho del final
import { useEffect, useState } from 'react';
import { newId as freshId } from '@/data/ids';
import type { LessonMoment } from '@/engines/lessonMoments';

const KEY = 'studiare.dudas.v1';
/** Con el id de la cuenta al final. La usa Cerrar sesión para quitarlas del navegador */
export const DOUBTS_KEY_PREFIX = `${KEY}.`;
const EVENT = 'studiare:dudas';

/** Una duda cabe en un mensaje. Lo que pase de aquí se corta al guardar */
export const DOUBT_MAX_LENGTH = 500;
/** Tope por cuenta en este dispositivo. Al pasarlo se van las más viejas ya enviadas, y luego las más viejas */
export const DOUBT_MAX_COUNT = 200;

export interface LessonDoubt {
  id: string;
  /** El curso, que es la materia. Las dudas se mandan al instructor de ese curso */
  subjectSlug: string;
  lessonId: string;
  lessonTitle: string;
  text: string;
  /** El minuto del video, si el reproductor lo informa */
  moment: LessonMoment | null;
  createdAt: number;
  /** Cuándo se mandó por WhatsApp. null si sigue pendiente */
  sentAt: number | null;
}

export interface DoubtTarget {
  subjectSlug: string;
  lessonId: string;
  lessonTitle: string;
}

const isMoment = (value: unknown): value is LessonMoment =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as LessonMoment).part === 'number' &&
  typeof (value as LessonMoment).seconds === 'number';

function isDoubt(value: unknown): value is LessonDoubt {
  if (typeof value !== 'object' || value === null) return false;
  const one = value as Record<string, unknown>;
  return (
    typeof one.id === 'string' &&
    typeof one.subjectSlug === 'string' &&
    typeof one.lessonId === 'string' &&
    typeof one.lessonTitle === 'string' &&
    typeof one.text === 'string' &&
    (one.moment === null || isMoment(one.moment)) &&
    typeof one.createdAt === 'number' &&
    (one.sentAt === null || typeof one.sentAt === 'number')
  );
}

const keyOf = (userId: string) => `${DOUBTS_KEY_PREFIX}${userId}`;

/** Las dudas de una cuenta, de la más vieja a la más nueva. Lo que no tenga la forma esperada se ignora */
export function readDoubts(userId: string): LessonDoubt[] {
  try {
    const raw = localStorage.getItem(keyOf(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isDoubt) : [];
  } catch {
    return [];
  }
}

function write(userId: string, doubts: readonly LessonDoubt[]): boolean {
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify(doubts));
    window.dispatchEvent(new Event(EVENT));
    return true;
  } catch {
    return false;
  }
}

/** El texto de una duda como se guarda. Sin espacios de sobra y con tope de largo */
export const cleanDoubtText = (text: string): string =>
  text.replace(/\s+/g, ' ').trim().slice(0, DOUBT_MAX_LENGTH);

/** Deja sitio para una más. Primero salen las enviadas más viejas y después las pendientes más viejas */
export function trimDoubts(doubts: readonly LessonDoubt[], max: number): LessonDoubt[] {
  const next = [...doubts];
  while (next.length > max) {
    const sent = next.findIndex((one) => one.sentAt !== null);
    next.splice(sent === -1 ? 0 : sent, 1);
  }
  return next;
}

export type AddDoubtResult = 'saved' | 'empty' | 'repeated' | 'failed';

/** Guarda una duda. La misma duda pendiente en la misma clase no se guarda dos veces */
export function addDoubt(
  userId: string,
  target: DoubtTarget,
  text: string,
  moment: LessonMoment | null,
  now: number = Date.now(),
  newId: () => string = freshId,
): AddDoubtResult {
  const clean = cleanDoubtText(text);
  if (clean === '') return 'empty';
  const doubts = readDoubts(userId);
  const repeated = doubts.some(
    (one) => one.lessonId === target.lessonId && one.text === clean && one.sentAt === null,
  );
  if (repeated) return 'repeated';
  const next = trimDoubts(
    [...doubts, { id: newId(), ...target, text: clean, moment, createdAt: now, sentAt: null }],
    DOUBT_MAX_COUNT,
  );
  return write(userId, next) ? 'saved' : 'failed';
}

export function removeDoubt(userId: string, id: string): void {
  write(
    userId,
    readDoubts(userId).filter((one) => one.id !== id),
  );
}

/** Marca como enviadas las dudas que salieron en el mensaje */
export function markDoubtsSent(
  userId: string,
  ids: readonly string[],
  now: number = Date.now(),
): void {
  const sent = new Set(ids);
  write(
    userId,
    readDoubts(userId).map((one) => (sent.has(one.id) ? { ...one, sentAt: now } : one)),
  );
}

/** Regresa a pendiente una duda que quedó como enviada al abrir WhatsApp y al final no se mandó */
export function markDoubtPending(userId: string, id: string): void {
  write(
    userId,
    readDoubts(userId).map((one) => (one.id === id ? { ...one, sentAt: null } : one)),
  );
}

/** Las dudas de un curso que faltan por mandar */
export const pendingDoubts = (doubts: readonly LessonDoubt[], subjectSlug: string): LessonDoubt[] =>
  doubts.filter((one) => one.subjectSlug === subjectSlug && one.sentAt === null);

export interface DoubtGroup {
  lessonId: string;
  lessonTitle: string;
  doubts: LessonDoubt[];
}

/** Las dudas de un curso agrupadas por clase. Primero la clase actual y después las demás, por la más reciente */
export function groupDoubts(
  doubts: readonly LessonDoubt[],
  subjectSlug: string,
  currentLessonId: string | null,
): DoubtGroup[] {
  const groups = new Map<string, DoubtGroup>();
  for (const one of doubts) {
    if (one.subjectSlug !== subjectSlug) continue;
    const group = groups.get(one.lessonId) ?? {
      lessonId: one.lessonId,
      lessonTitle: one.lessonTitle,
      doubts: [],
    };
    group.doubts.push(one);
    // El título más reciente manda, por si la clase cambió de nombre
    group.lessonTitle = one.lessonTitle;
    groups.set(one.lessonId, group);
  }
  const latest = (group: DoubtGroup) => Math.max(...group.doubts.map((one) => one.createdAt));
  return [...groups.values()].sort((a, b) => {
    if (a.lessonId === currentLessonId) return -1;
    if (b.lessonId === currentLessonId) return 1;
    return latest(b) - latest(a);
  });
}

/** Las dudas de la cuenta, que se actualizan al guardar, quitar o mandar. Sin cuenta, ninguna */
export function useDoubts(userId: string | null): LessonDoubt[] {
  const [value, setValue] = useState<LessonDoubt[]>(() => (userId ? readDoubts(userId) : []));
  useEffect(() => {
    const update = () => {
      setValue(userId ? readDoubts(userId) : []);
    };
    update();
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, [userId]);
  return value;
}

/** Lo que va en el mensaje de WhatsApp. Las dudas pendientes de un curso, por clase, con su minuto si lo tienen */
export function doubtMessageGroups(
  pending: readonly LessonDoubt[],
  subjectSlug: string,
  currentLessonId: string | null,
  clockOf: (seconds: number) => string,
): { lesson: string; doubts: { text: string; clock: string | null }[] }[] {
  return groupDoubts(pending, subjectSlug, currentLessonId).map((group) => ({
    lesson: group.lessonTitle,
    doubts: group.doubts.map((one) => ({
      text: one.text,
      clock: one.moment ? clockOf(one.moment.seconds) : null,
    })),
  }));
}
