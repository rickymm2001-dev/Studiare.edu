// Las respuestas a medias de un cuestionario, guardadas solo en este dispositivo, por cuenta y por cuestionario. Así
// recargar la página o salir y volver no borra lo contestado. El servidor no guarda nada hasta el envío, y el reloj de
// un cuestionario con tiempo lo lleva él. Aquí solo se anota a qué inicio pertenecen las respuestas, para no revivirlas
// en otro intento. Lo que se lee se revisa con cuidado, porque el almacenamiento puede traer cualquier cosa
import type { OpenedQuiz, QuizAnswer, QuizQuestion } from '@/data/catalog/quizzes';
import { isAnswered, type QuizDraft } from './quizAnswers';

export const QUIZ_DRAFT_PREFIX = 'studiare.cuestionario.borrador.v1.';

/** Lo más largo que acepta el servidor en una respuesta de completar */
const MAX_TEXT = 500;

export interface StoredQuizDraft {
  /** El inicio del intento con tiempo al que pertenecen. null en un cuestionario sin tiempo */
  attemptId: string | null;
  /** Cuándo se acaba el tiempo según el reloj de este dispositivo, en milisegundos. null sin tiempo */
  deadline: number | null;
  answers: QuizDraft;
  /** Los ids de las preguntas marcadas para volver a ellas. No viene si no hay ninguna */
  flags?: string[];
  /** La página en la que iba, desde cero. No viene en la primera ni en los borradores de antes de las páginas */
  page?: number;
  /** Cuándo se guardó por última vez, en milisegundos */
  savedAt: number;
}

function storageOf(storage: Storage | null | undefined): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const keyOf = (accountId: string, quizId: string) => `${QUIZ_DRAFT_PREFIX}${accountId}.${quizId}`;

/** Una respuesta es un texto o una lista de textos */
function isAnswer(value: unknown): value is QuizAnswer {
  return (
    typeof value === 'string' ||
    (Array.isArray(value) && value.every((item) => typeof item === 'string'))
  );
}

export function readQuizDraft(
  accountId: string,
  quizId: string,
  storage?: Storage | null,
): StoredQuizDraft | null {
  const store = storageOf(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(keyOf(accountId, quizId));
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    const attemptId = record.attemptId;
    if (attemptId !== null && (typeof attemptId !== 'string' || attemptId === '')) return null;
    const answers: QuizDraft = {};
    if (typeof record.answers === 'object' && record.answers !== null) {
      for (const [id, value] of Object.entries(record.answers as Record<string, unknown>)) {
        if (isAnswer(value)) answers[id] = value;
      }
    }
    const flags = Array.isArray(record.flags)
      ? record.flags.filter((id): id is string => typeof id === 'string')
      : [];
    const page = record.page;
    return {
      attemptId,
      deadline:
        typeof record.deadline === 'number' && Number.isFinite(record.deadline)
          ? record.deadline
          : null,
      answers,
      ...(flags.length > 0 ? { flags } : {}),
      ...(typeof page === 'number' && Number.isInteger(page) && page > 0 ? { page } : {}),
      savedAt:
        typeof record.savedAt === 'number' && Number.isFinite(record.savedAt) ? record.savedAt : 0,
    };
  } catch {
    return null;
  }
}

export function writeQuizDraft(
  accountId: string,
  quizId: string,
  draft: StoredQuizDraft,
  storage?: Storage | null,
): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.setItem(keyOf(accountId, quizId), JSON.stringify(draft));
  } catch {
    // Sin espacio o sin permiso. El cuestionario sigue, solo no sobrevive a una recarga
  }
}

export function clearQuizDraft(accountId: string, quizId: string, storage?: Storage | null): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(keyOf(accountId, quizId));
  } catch {
    // Nada que hacer
  }
}

/** La respuesta guardada de una pregunta, solo si todavía tiene la forma de esa pregunta */
function validAnswer(question: QuizQuestion, value: QuizAnswer): QuizAnswer | null {
  if (question.kind === 'fill_blank') {
    return typeof value === 'string' && value.length <= MAX_TEXT ? value : null;
  }
  const ids = new Set(question.options.map((option) => option.id));
  if (question.kind === 'multiple') {
    if (!Array.isArray(value)) return null;
    // En el orden de las opciones y sin repetir, como las arma toggleOption
    const chosen = new Set(value);
    return question.options.map((option) => option.id).filter((id) => chosen.has(id));
  }
  return typeof value === 'string' && ids.has(value) ? value : null;
}

/**
 * Lo guardado que sirve para el cuestionario recién abierto. Solo si es del mismo inicio (o si ninguno de los dos tiene
 * tiempo), y solo las preguntas y las opciones que siguen existiendo. Si el inicio es otro, el intento anterior ya se
 * envió o se venció, y sus respuestas no se reviven en uno nuevo
 */
export function restoreQuizDraft(
  stored: StoredQuizDraft | null,
  quiz: Pick<OpenedQuiz, 'attemptId' | 'questions'>,
): QuizDraft {
  if (stored === null) return {};
  // Otro inicio. El intento anterior ya cerró
  if (stored.attemptId !== quiz.attemptId) return {};
  const draft: QuizDraft = {};
  for (const question of quiz.questions) {
    const value = stored.answers[question.id];
    if (value === undefined) continue;
    const valid = validAnswer(question, value);
    if (valid !== null && isAnswered(question, { [question.id]: valid }))
      draft[question.id] = valid;
  }
  return draft;
}

/** Las marcas y la página donde iba */
export interface QuizPlace {
  flags: string[];
  page: number;
}

/**
 * Dónde iba el alumno, con la misma regla que las respuestas. Solo del mismo inicio, solo marcas de preguntas que siguen
 * existiendo y solo una página que todavía existe. Si no, empieza en la primera. Sin tiempo pide además que haya
 * respuestas que recuperar, porque sin ellas el inicio ofrece Empezar y ese intento es nuevo
 */
export function restoreQuizPlace(
  stored: StoredQuizDraft | null,
  quiz: Pick<OpenedQuiz, 'attemptId' | 'questions'>,
): QuizPlace {
  if (stored?.attemptId !== quiz.attemptId) return { flags: [], page: 0 };
  if (quiz.attemptId === null && Object.keys(restoreQuizDraft(stored, quiz)).length === 0) {
    return { flags: [], page: 0 };
  }
  const flagged = new Set(stored.flags ?? []);
  const page = stored.page ?? 0;
  return {
    flags: quiz.questions.map((question) => question.id).filter((id) => flagged.has(id)),
    page: page < quiz.questions.length ? page : 0,
  };
}

/** Cuántas respuestas guardadas no están vacías */
export function storedAnswerCount(stored: StoredQuizDraft | null): number {
  if (stored === null) return 0;
  return Object.values(stored.answers).filter((value) =>
    Array.isArray(value) ? value.length > 0 : value.trim() !== '',
  ).length;
}
