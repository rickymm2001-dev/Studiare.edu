// Lo que el alumno va contestando en el simulador, guardado solo en este navegador por intento. Así recargar la
// página o volver al simulador abierto no borra lo contestado. El servidor no guarda nada hasta la entrega. Lo que
// se lee se revisa con cuidado, porque el almacenamiento puede traer cualquier cosa
import type { ExamAnswer, ExamQuestion } from '@/data/catalog/partialExam';

export const EXAM_DRAFT_PREFIX = 'studiare.partial-exam.v1.';

export interface ExamDraft {
  answers: Record<string, ExamAnswer>;
  flagged: string[];
  /** La página donde se quedó. Falta en un borrador viejo */
  page?: number;
}

const EMPTY: ExamDraft = { answers: {}, flagged: [] };

function storageOf(storage: Storage | null | undefined): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Una respuesta es válida si es un texto o una lista de textos */
function isAnswer(value: unknown): value is ExamAnswer {
  return (
    typeof value === 'string' ||
    (Array.isArray(value) && value.every((item) => typeof item === 'string'))
  );
}

export function readExamDraft(
  attemptId: string,
  questions: readonly ExamQuestion[],
  storage?: Storage | null,
): ExamDraft {
  const store = storageOf(storage);
  if (!store) return EMPTY;
  try {
    const raw = store.getItem(EXAM_DRAFT_PREFIX + attemptId);
    if (raw === null) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return EMPTY;
    const record = parsed as { answers?: unknown; flagged?: unknown; page?: unknown };
    const ids = new Set(questions.map((question) => question.id));
    const answers: Record<string, ExamAnswer> = {};
    if (typeof record.answers === 'object' && record.answers !== null) {
      for (const [id, value] of Object.entries(record.answers as Record<string, unknown>)) {
        if (ids.has(id) && isAnswer(value)) answers[id] = value;
      }
    }
    const flagged = Array.isArray(record.flagged)
      ? record.flagged.filter((id): id is string => typeof id === 'string' && ids.has(id))
      : [];
    const page = record.page;
    const known =
      typeof page === 'number' && Number.isInteger(page) && page > 0 && page < questions.length;
    return { answers, flagged, ...(known ? { page } : {}) };
  } catch {
    return EMPTY;
  }
}

export function writeExamDraft(
  attemptId: string,
  draft: ExamDraft,
  storage?: Storage | null,
): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.setItem(EXAM_DRAFT_PREFIX + attemptId, JSON.stringify(draft));
  } catch {
    // Sin espacio o sin permiso. El simulador sigue, solo no sobrevive a una recarga
  }
}

export function clearExamDraft(attemptId: string, storage?: Storage | null): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(EXAM_DRAFT_PREFIX + attemptId);
  } catch {
    // Nada que hacer
  }
}
