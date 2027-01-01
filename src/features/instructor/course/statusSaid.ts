// Qué decir antes y después de cambiar el estado de un curso, una unidad o una clase. Lo usan la página del curso y la de la clase
import type { TreeLesson } from '@/data/instructor/instructorApi';
import { text } from '../instructorState';
import type { Kind } from './courseActions';

export function statusSaid(kind: Kind, now: TreeLesson['status']): string {
  const said = text.statusSaid[kind];
  return now === 'pending' ? said.pending : now === 'hidden' ? said.hidden : said.published;
}

/**
 * Lo que se avisa antes de enviar o publicar una clase que no lleva un video listo ni archivos. También va en la pregunta de los
 * cambios sin guardar, para no preguntar dos veces
 */
export const bareLessonSaid = (title: string, sends: boolean, onWay: boolean): string =>
  `${onWay ? text.bareLesson.onWay(title) : text.bareLesson.missing(title)} ${text.bareLesson.rule(sends)}`;
