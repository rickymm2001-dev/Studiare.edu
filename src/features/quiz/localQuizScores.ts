// El último resultado de cada cuestionario, guardado solo en este dispositivo. El servidor guarda cada intento
// (quiz_attempts, solo se agrega), pero hoy no hay una lectura de ellos para el alumno. Con esto la clase muestra tu
// último resultado y marca el paso de ponerte a prueba. Se puede perder al limpiar el navegador
import { useEffect, useState } from 'react';

const KEY = 'studiare.cuestionario.ultimo.v1';
const EVENT = 'studiare:cuestionario';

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
    store[quizId] = { score: score === null ? null : Math.round(score), at: now };
    localStorage.setItem(KEY, JSON.stringify(store));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // Sin almacenamiento no se recuerda
  }
}

export function readQuizScore(quizId: string): LocalQuizScore | null {
  return read()[quizId] ?? null;
}

/** Cuándo se envió por última vez cada cuestionario en este dispositivo. Lo usa la racha de pregrado */
export function quizScoreTimes(): number[] {
  const times: number[] = [];
  for (const entry of Object.values(read())) {
    const at: unknown = (entry as { at?: unknown } | null)?.at;
    if (typeof at === 'number' && Number.isFinite(at)) times.push(at);
  }
  return times;
}

/** Los últimos resultados de varios cuestionarios, que se actualizan al contestar uno */
export function useQuizScores(quizIds: readonly string[]): ReadonlyMap<string, LocalQuizScore> {
  const key = quizIds.join('|');
  const compute = () => {
    const store = read();
    const out = new Map<string, LocalQuizScore>();
    for (const id of quizIds) {
      const found = store[id];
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
  }, [key]);
  return value;
}
