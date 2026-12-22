// El último resultado de cada cuestionario, guardado en este dispositivo. El servidor guarda cada intento
// (quiz_attempts, solo se agrega) y la clase muestra el que él dice (my_quiz_grades). Lo de aquí es el respaldo,
// para cuando el servidor no contesta o todavía no trae esa vista, y para el instante después de contestar. Se puede
// perder al limpiar el navegador. Cada resultado va atado a la cuenta con la que se contestó, así en un
// navegador compartido no se ve ni suma racha en otra. Los guardados antes sin cuenta ya no se leen
import { useEffect, useState } from 'react';
import { usePreferences } from '@/app/preferences';

const KEY = 'studiare.cuestionario.ultimo.v1';
const EVENT = 'studiare:cuestionario';

const currentOwner = (): string => usePreferences.getState().sessionUserId ?? '';
const entryKey = (owner: string, quizId: string): string => `${owner}/${quizId}`;

export interface LocalQuizScore {
  /** De 0 a 100. null si no tenía preguntas calificadas */
  score: number | null;
  at: number;
}

function read(): Record<string, LocalQuizScore> {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed !== null && typeof parsed === 'object'
      ? (parsed as Record<string, LocalQuizScore>)
      : {};
  } catch {
    return {};
  }
}

export function recordQuizScore(quizId: string, score: number | null, now: number = Date.now()) {
  try {
    const store = read();
    store[entryKey(currentOwner(), quizId)] = {
      score: score === null ? null : Math.round(score),
      at: now,
    };
    localStorage.setItem(KEY, JSON.stringify(store));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // Sin almacenamiento no se recuerda
  }
}

export function readQuizScore(quizId: string): LocalQuizScore | null {
  return read()[entryKey(currentOwner(), quizId)] ?? null;
}

/** Lo que el servidor guarda del último intento de un cuestionario. Solo de los que ya tienen algún intento */
export interface ServerQuizScore {
  /** De 0 a 100. null si no tenía preguntas calificadas */
  score: number | null;
  /** Cuándo se envió, en milisegundos. null si no se sabe */
  at: number | null;
}

/**
 * El último resultado que se muestra en la clase. Manda el servidor, que lo sabe desde cualquier dispositivo. El de
 * este dispositivo queda de respaldo, cuando el servidor no contesta o todavía no trae esa vista, y también gana
 * cuando es más nuevo que el del servidor, que pasa justo al volver de contestar. null es que no se ha contestado
 */
export function latestQuizScore(
  server: ServerQuizScore | undefined,
  local: LocalQuizScore | undefined,
): { score: number | null } | null {
  if (!server) return local ? { score: local.score } : null;
  if (local && (server.at === null || local.at > server.at)) return { score: local.score };
  return { score: server.score };
}

/** Cuándo envió esa cuenta por última vez cada cuestionario en este dispositivo. Lo usa la racha de pregrado */
export function quizScoreTimes(owner: string): number[] {
  const times: number[] = [];
  const prefix = entryKey(owner, '');
  for (const [key, entry] of Object.entries(read())) {
    if (!key.startsWith(prefix)) continue;
    const at: unknown = (entry as { at?: unknown } | null)?.at;
    if (typeof at === 'number' && Number.isFinite(at)) times.push(at);
  }
  return times;
}

/** Los últimos resultados de varios cuestionarios, que se actualizan al contestar uno */
export function useQuizScores(quizIds: readonly string[]): ReadonlyMap<string, LocalQuizScore> {
  const owner = usePreferences((state) => state.sessionUserId) ?? '';
  const key = quizIds.join('|');
  const compute = () => {
    const store = read();
    const out = new Map<string, LocalQuizScore>();
    for (const id of quizIds) {
      const found = store[entryKey(owner, id)];
      if (found) out.set(id, found);
    }
    return out;
  };
  const [value, setValue] = useState(compute);
  useEffect(() => {
    const update = () => {
      setValue(compute());
    };
    update();
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key es el texto de quizIds
  }, [key, owner]);
  return value;
}
