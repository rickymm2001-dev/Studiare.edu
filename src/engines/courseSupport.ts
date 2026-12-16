// Seguimiento del instructor por WhatsApp y Meet. Funciones puras, sin React ni red. El porcentaje de una materia es el
// de sus clases publicadas que cubre un acceso, la misma regla que support_coverage_pct en la base
// (20270116000001_course_support.sql). Aquí sirve para la vista previa, por ejemplo cuánto subiría con lo que hay en el
// carrito. Lo que de verdad abre el número de WhatsApp y los enlaces de Meet lo decide siempre la base

/** Lo mínimo de una materia que hace falta para medirla */
export interface SupportSubjectShape {
  id: string;
  blocks: readonly { id: string; lessons: readonly { id: string }[] }[];
}

/** Lo que cubre una compra o un acceso vigente */
export type SupportCover =
  | { scope: 'all_courses' }
  | { scope: 'subject'; subjectId: string }
  | { scope: 'block'; blockId: string }
  | { scope: 'lesson'; lessonId: string };

export type SupportTier = 'none' | 'whatsapp' | 'group';

/** Cuántas clases publicadas de la materia cubre un acceso */
function coveredLessons(subject: SupportSubjectShape, covers: readonly SupportCover[]): number {
  const lessons = subject.blocks.flatMap((block) =>
    block.lessons.map((lesson) => ({ id: lesson.id, blockId: block.id })),
  );
  if (
    covers.some(
      (cover) =>
        cover.scope === 'all_courses' ||
        (cover.scope === 'subject' && cover.subjectId === subject.id),
    )
  ) {
    return lessons.length;
  }
  const blocks = new Set(
    covers.flatMap((cover) => (cover.scope === 'block' ? [cover.blockId] : [])),
  );
  const single = new Set(
    covers.flatMap((cover) => (cover.scope === 'lesson' ? [cover.lessonId] : [])),
  );
  return lessons.filter((lesson) => blocks.has(lesson.blockId) || single.has(lesson.id)).length;
}

/** Cuántas clases publicadas tiene la materia */
export function lessonTotal(subject: SupportSubjectShape): number {
  return subject.blocks.reduce((sum, block) => sum + block.lessons.length, 0);
}

/** Porcentaje de 0 a 100, redondeado hacia abajo para que 49.9 no cuente como 50. Sin clases da 0 */
export function coveragePct(subject: SupportSubjectShape, covers: readonly SupportCover[]): number {
  const total = lessonTotal(subject);
  if (total === 0) return 0;
  return Math.floor((100 * coveredLessons(subject, covers)) / total);
}

/**
 * Cuántas clases más hacen falta para llegar al porcentaje de la sesión en vivo, con la misma regla que coveragePct.
 * 0 si ya llegó o si la materia no tiene clases
 */
export function lessonsToLive(
  subject: SupportSubjectShape,
  covers: readonly SupportCover[],
  liveThresholdPct: number,
): number {
  const total = lessonTotal(subject);
  if (total === 0) return 0;
  return Math.max(0, Math.ceil((liveThresholdPct * total) / 100) - coveredLessons(subject, covers));
}

export function supportTier(pct: number, liveThresholdPct: number): SupportTier {
  if (pct <= 0) return 'none';
  return pct >= liveThresholdPct ? 'group' : 'whatsapp';
}

/** Cuántos puntos faltan para el Meet. 0 si ya llegó */
export function pointsToLive(pct: number, liveThresholdPct: number): number {
  return Math.max(0, liveThresholdPct - pct);
}

const E164 = /^\+[1-9][0-9]{7,14}$/;

/**
 * Enlace de WhatsApp para escribir a un número con un mensaje ya escrito. Usa wa.me, que abre la app en el teléfono y
 * WhatsApp Web en la computadora. Null si el número no tiene formato internacional
 */
export function whatsappChatLink(e164: string, message: string): string | null {
  if (!E164.test(e164)) return null;
  const digits = e164.slice(1);
  const text = message.trim();
  return text
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${digits}`;
}

/** Enlace para compartir un texto por WhatsApp sin número, el alumno elige a quién */
export function whatsappShareLink(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message.trim())}`;
}

/** Minuto del video como 12:34 o 1:02:03 */
export function clockLabel(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Los códigos de grupo son ocho letras y números, sin 0, O, 1, I ni L */
export const GROUP_CODE = /^[A-HJKMNP-Z2-9]{8}$/;

export function normalizeGroupCode(raw: string): string | null {
  const code = raw.replace(/[\s-]/g, '').toUpperCase();
  return GROUP_CODE.test(code) ? code : null;
}

/** Nombre de grupo válido, de 3 a 40 letras sin contar espacios de las orillas */
export function validGroupName(raw: string): boolean {
  const name = raw.trim();
  return name.length >= 3 && name.length <= 40;
}

/** Cuándo es la sesión semanal en vivo. weekday 0 es domingo. La hora es de la Ciudad de México */
export interface WeeklySlot {
  weekday: number;
  /** Como 20:00 */
  time: string;
  minutes: number;
}

/** La Ciudad de México está en UTC menos 6 todo el año desde octubre de 2022 */
const MEXICO_CITY_OFFSET_MS = -6 * 60 * 60 * 1000;

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * La próxima sesión, en hora local de la Ciudad de México, como fecha y hora sin zona (YYYYMMDDTHHMMSS), que es lo
 * que pide Google Calendar con ctz. Si hoy es el día y la sesión ya empezó hace más de su duración, es la de la
 * semana siguiente
 */
export function nextSlotLocal(
  slot: WeeklySlot,
  now: Date,
): { start: string; end: string; dateLabel: { day: number; month: number; year: number } } | null {
  const match = /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(slot.time);
  if (!match || slot.weekday < 0 || slot.weekday > 6) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  // Un reloj en hora de México leído con los métodos UTC
  const local = new Date(now.getTime() + MEXICO_CITY_OFFSET_MS);
  const nowMinutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  let days = (slot.weekday - local.getUTCDay() + 7) % 7;
  if (days === 0 && nowMinutes >= hour * 60 + minute + slot.minutes) days = 7;
  const start = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + days, hour, minute),
  );
  const end = new Date(start.getTime() + slot.minutes * 60 * 1000);
  const stamp = (d: Date) =>
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}00`;
  return {
    start: stamp(start),
    end: stamp(end),
    dateLabel: {
      day: start.getUTCDate(),
      month: start.getUTCMonth() + 1,
      year: start.getUTCFullYear(),
    },
  };
}

/**
 * Enlace que abre Google Calendar con la sesión semanal ya llena (título, día, hora, que se repite cada semana, y el
 * enlace de Meet como lugar). No pide permisos ni conecta cuentas, el alumno solo pulsa Guardar
 */
export function googleCalendarLink(
  slot: WeeklySlot,
  now: Date,
  event: { title: string; details: string; location: string },
): string | null {
  const next = nextSlotLocal(slot, now);
  if (!next) return null;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${next.start}/${next.end}`,
    ctz: 'America/Mexico_City',
    details: event.details,
    location: event.location,
    recur: 'RRULE:FREQ=WEEKLY',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
