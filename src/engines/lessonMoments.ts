// Minutos de una clase (Clase como centro). Funciones puras. Cada línea de un apunte puede apuntar a un
// momento del video, la parte y el segundo, y la dirección /clase/:id?t=&parte= lleva a ese momento.

/**
 * Un momento de la clase, la parte del video y el segundo dentro de ella. Las partes se numeran como en el
 * reproductor y en el servidor, desde 1
 */
export interface LessonMoment {
  part: number;
  seconds: number;
}

export type MomentMap = Readonly<Record<string, LessonMoment>>;

/** Una línea con todo lo que cuelga de ella, solo lo que hace falta para podar */
interface NodeLike {
  id: string;
  children: readonly NodeLike[];
}

/** Segundo válido, entero y no negativo. Lo que no sea número finito vale 0 */
function wholeSeconds(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/** Parte válida, entera y desde 1. Lo que no sea número finito, o sea menor, vale 1 */
function wholePart(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1;
}

/** El momento limpio, con la parte desde 1 y el segundo no negativo */
export function normalizeMoment(moment: LessonMoment): LessonMoment {
  return { part: wholePart(moment.part), seconds: wholeSeconds(moment.seconds) };
}

/** Los IDs de todas las líneas del árbol */
function collectIds(nodes: readonly NodeLike[], into: Set<string>): Set<string> {
  for (const node of nodes) {
    into.add(node.id);
    collectIds(node.children, into);
  }
  return into;
}

/**
 * Quita los minutos de las líneas que ya no existen. Devuelve el mismo objeto si no hubo nada que
 * quitar, así quien guarda puede saber que no cambió. undefined si no queda ninguno
 */
export function pruneMoments(
  moments: MomentMap | undefined,
  nodes: readonly NodeLike[],
): MomentMap | undefined {
  if (!moments) return undefined;
  const ids = collectIds(nodes, new Set());
  const entries = Object.entries(moments);
  const kept = entries.filter(([id]) => ids.has(id));
  if (kept.length === 0) return undefined;
  return kept.length === entries.length ? moments : Object.fromEntries(kept);
}

/** Pone o quita (null) el minuto de una línea, sin tocar el objeto de entrada */
export function withMoment(
  moments: MomentMap | undefined,
  nodeId: string,
  at: LessonMoment | null,
): MomentMap | undefined {
  const rest = Object.fromEntries(Object.entries(moments ?? {}).filter(([id]) => id !== nodeId));
  const next = at === null ? rest : { ...rest, [nodeId]: normalizeMoment(at) };
  return Object.keys(next).length === 0 ? undefined : next;
}

/** Orden de la clase, primero la parte y luego el segundo */
export function compareMoments(a: LessonMoment, b: LessonMoment): number {
  return a.part - b.part || a.seconds - b.seconds;
}

/** Los minutos como lista ordenada por parte y segundo. Empata por ID para que sea estable */
export function sortedMoments(
  moments: MomentMap | undefined,
): { nodeId: string; moment: LessonMoment }[] {
  return Object.entries(moments ?? {})
    .map(([nodeId, moment]) => ({ nodeId, moment }))
    .sort((a, b) => compareMoments(a.moment, b.moment) || a.nodeId.localeCompare(b.nodeId));
}

/** Segundos como reloj, 5:07 y con horas 1:05:07 */
export function formatLessonClock(seconds: number): string {
  const total = wholeSeconds(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** El reloj del momento. Con varias partes dice cuál, Parte 2 · 5:07 */
export function formatMoment(moment: LessonMoment, parts = 1): string {
  const clock = formatLessonClock(moment.seconds);
  return parts > 1 ? `Parte ${wholePart(moment.part)} · ${clock}` : clock;
}

/**
 * La dirección de la clase en un momento. La parte 1 no se escribe y sin momento queda la clase sola.
 * parte va en la dirección con la numeración del video, que empieza en 1
 */
export function lessonPath(lessonId: string, moment?: LessonMoment | null): string {
  const base = `/clase/${encodeURIComponent(lessonId)}`;
  if (!moment) return base;
  const at = normalizeMoment(moment);
  const query = new URLSearchParams({ t: String(at.seconds) });
  if (at.part > 1) query.set('parte', String(at.part));
  return `${base}?${query.toString()}`;
}

/** Entero no negativo de un texto, o null si no lo es. Tolera espacios y decimales, 90.7 vale 90 */
function parseWhole(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const text = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Math.floor(Number(text));
  return Number.isSafeInteger(value) ? value : null;
}

/**
 * Lee t y parte de la dirección. Tolerante, un valor roto se ignora y no tira la pantalla. Sin t no hay
 * momento aunque haya parte, porque saltar a una parte sin segundo no es un momento guardable
 */
export function parseLessonMoment(
  params: URLSearchParams | { get(name: string): string | null },
): LessonMoment | null {
  const seconds = parseWhole(params.get('t'));
  if (seconds === null) return null;
  return { part: wholePart(parseWhole(params.get('parte')) ?? 1), seconds };
}
