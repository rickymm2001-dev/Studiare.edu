// Qué cubre cada acceso vigente (C2). Funciones puras, sin React ni red. Sirven para decidir si la tienda
// muestra Comprar o Ya lo tienes, y hasta cuándo. Trabajan con las filas de my_access, que ya excluyen lo
// quitado, y aun así revisan las fechas contra el momento que reciben, para no depender del reloj de la base
import type { AccessEntry } from './myCourses';

/** Lo que se quiere saber si está cubierto. Para un bloque va su materia, y para una clase su bloque y su materia */
export interface CoverageTarget {
  subjectId: string;
  blockId?: string;
  lessonId?: string;
}

function isActive(entry: AccessEntry, now: Date): boolean {
  return Date.parse(entry.startsAt) <= now.getTime() && Date.parse(entry.endsAt) > now.getTime();
}

function covers(entry: AccessEntry, target: CoverageTarget): boolean {
  switch (entry.scope) {
    case 'all_courses':
      return true;
    case 'subject':
      return entry.subjectId === target.subjectId;
    case 'block':
      return target.blockId !== undefined && entry.blockId === target.blockId;
    case 'lesson':
      return target.lessonId !== undefined && entry.lessonId === target.lessonId;
    default:
      return false;
  }
}

/**
 * El acceso vigente que cubre el destino. Un acceso a todos los cursos o a la materia cubre cualquier cosa de
 * esa materia, uno a un bloque cubre ese bloque y sus clases, y uno a una clase cubre esa clase. Si varios
 * cubren, da el que vence más lejos. Null si nada lo cubre. Un destino de materia solo lo cubren todos los
 * cursos o la propia materia, y uno de bloque necesita su blockId
 */
export function coveringAccess(
  rows: readonly AccessEntry[],
  target: CoverageTarget,
  now: Date,
): AccessEntry | null {
  let best: AccessEntry | null = null;
  for (const entry of rows) {
    if (!isActive(entry, now) || !covers(entry, target)) continue;
    if (best === null || Date.parse(entry.endsAt) > Date.parse(best.endsAt)) best = entry;
  }
  return best;
}

/**
 * Un acceso a un curso. Solo cuentan una clase, un bloque, una materia o todos los cursos. Las herramientas y la
 * inteligencia artificial (ai) nunca son un curso
 */
const grantsCourse = (entry: AccessEntry): boolean =>
  entry.scope === 'lesson' ||
  entry.scope === 'block' ||
  entry.scope === 'subject' ||
  entry.scope === 'all_courses';

/**
 * Si el alumno tiene las herramientas (apuntes y repaso) abiertas. Por ahora cuenta un acceso vigente de
 * herramientas O cualquier acceso vigente a un curso.
 * PENDIENTE de confirmar con Ricardo. La alternativa es que cuenten solo las herramientas. En el cliente esa
 * regla vive solo aquí. El servidor la repite en outlines_open (20270118000002_outlines_course_access.sql), que
 * decide si los apuntes se guardan en la nube y suma el plan de pago del ENARM. Cambiar esta función es cambiar
 * también aquella, o los apuntes de quien ve Apuntes abierto se quedarían solo en su dispositivo
 */
export function hasToolsAccess(rows: readonly AccessEntry[], now: Date): boolean {
  return rows.some(
    (entry) => isActive(entry, now) && (entry.scope === 'tools' || grantsCourse(entry)),
  );
}

/**
 * Si el alumno tiene la inteligencia artificial vigente. Solo cuenta un acceso vigente con alcance ai, que da
 * el plan Premium (y Pro, por confirmar). Un acceso a un curso o a las herramientas no la abre. Es solo para
 * mostrar, porque el servidor decide con has_ai_access
 */
export function hasAiAccess(rows: readonly AccessEntry[], now: Date): boolean {
  return rows.some((entry) => isActive(entry, now) && entry.scope === 'ai');
}
