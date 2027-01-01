// Cómo se llega a una clase desde su curso y cómo se regresa a su renglón, o a los cuestionarios de su unidad

const LESSON_HASH = /^#clase-(.+)$/;

/** La clase de una dirección vieja, de cuando se abría dentro del curso. Los correos y los marcadores la siguen trayendo */
export const lessonInHash = (hash: string): string | null => LESSON_HASH.exec(hash)?.[1] ?? null;

/** El state para regresar al curso, con la clase de la que se viene. Lo demás, como el panel de origen, se conserva */
export const fromLesson = (state: unknown, lessonId: string): object => ({
  ...(typeof state === 'object' ? state : null),
  lesson: lessonId,
});

/** La clase de la que se viene, o null */
export function lessonInState(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('lesson' in state)) return null;
  return typeof state.lesson === 'string' ? state.lesson : null;
}

/** Lo pone la pantalla del cuestionario (QuizEditorScreen) al volver de uno de una unidad */
const UNIT_PARAM = 'unidad';

export const unitInSearch = (search: string): string | null =>
  new URLSearchParams(search).get(UNIT_PARAM);

export function withoutUnit(search: string): string {
  const rest = new URLSearchParams(search);
  rest.delete(UNIT_PARAM);
  return rest.toString();
}
