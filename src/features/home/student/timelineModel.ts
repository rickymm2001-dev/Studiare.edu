// Lo que sigue, en cuentas puras. Pone en una misma línea de cuatro semanas las fechas del alumno, los vencimientos, la
// sesión semanal en vivo y los repasos que ya están programados. Nada se proyecta ni se supone, solo lo que ya tiene día
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import { nextSlotLocal } from '@/engines/courseSupport';
import { addDays, daysBetween, weekStartOf } from '@/engines/studyDay';
import { subjectTone, type SubjectTone } from '@/ui/tones';
import type { HomeDate } from './boardModel';

export const TIMELINE_DAYS = 28;
const WEEK = 7;

export interface TimelineSession {
  id: string;
  course: string;
  instructor: string;
  /** 0 es domingo */
  weekday: number;
  /** Como 20:00, hora de la Ciudad de México */
  time: string;
  /** El día de la próxima, AAAA-MM-DD */
  day: string;
  days: number;
  tone: SubjectTone;
}

export interface TimelineBar {
  id: string;
  /** Cuál de los 28 días es */
  index: number;
  date: HomeDate;
}

export type TimelineEntry =
  | { kind: 'date'; id: string; day: string; days: number; date: HomeDate }
  | { kind: 'session'; id: string; day: string; days: number; session: TimelineSession }
  | { kind: 'peak'; id: string; day: string; days: number; count: number };

export interface Timeline {
  days: { day: string; past: boolean; today: boolean }[];
  /** El primero y el último día de cada semana */
  weeks: { from: string; to: string }[];
  /** Dónde cae hoy */
  todayIndex: number;
  /** Las fechas que caben en la línea */
  bars: TimelineBar[];
  /** Las que van después */
  later: HomeDate[];
  sessions: { session: TimelineSession; indices: number[] }[];
  reviews: number[];
  peak: { day: string; count: number } | null;
  /** Lo mismo en una lista por día, para el teléfono y el lector de pantalla */
  entries: TimelineEntry[];
}

/** El curso tiene sesión en vivo y el alumno ya alcanzó el porcentaje que pide */
export const hasLiveSession = (support: MySubjectSupport): boolean =>
  support.tier === 'group' &&
  (support.hasLive || support.liveUrl !== null || (support.group?.liveUrl ?? null) !== null);

/** Las sesiones con día y hora, de la más próxima a la más lejana. La hora del grupo manda sobre la del curso */
export function timelineSessions(
  supports: readonly MySubjectSupport[],
  today: string,
  now: Date,
): TimelineSession[] {
  return supports
    .flatMap((support) => {
      const slot = support.group?.liveSlot ?? support.liveSlot;
      const start = slot && hasLiveSession(support) ? nextSlotLocal(slot, now)?.start : undefined;
      if (!slot || !start) return [];
      const day = `${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6, 8)}`;
      return [
        {
          id: support.subjectId,
          course: support.subjectTitle,
          instructor: support.instructorName,
          weekday: slot.weekday,
          time: slot.time,
          day,
          days: Math.max(daysBetween(today, day), 0),
          tone: subjectTone(support.subjectSlug),
        },
      ];
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
}

/**
 * La sesión que va en la tarjeta de Inicio, la más próxima. La que todavía no tiene hora va al final, porque su enlace
 * también le sirve al alumno
 */
export function nextLiveSupport(
  supports: readonly MySubjectSupport[],
  sessions: readonly TimelineSession[],
): MySubjectSupport | null {
  const first = sessions[0];
  return (
    (first && supports.find((support) => support.subjectId === first.id)) ??
    supports.find(hasLiveSession) ??
    null
  );
}

export function buildTimeline(input: {
  today: string;
  dates: readonly HomeDate[];
  sessions: readonly TimelineSession[];
  /** Repasos programados por día */
  reviews: Readonly<Record<string, number>>;
}): Timeline {
  const { today, dates, sessions } = input;
  const start = weekStartOf(today);
  const todayIndex = daysBetween(start, today);
  const indexOf = (day: string): number => daysBetween(start, day);
  const days = Array.from({ length: TIMELINE_DAYS }, (_, index) => {
    const day = addDays(start, index);
    return { day, past: index < todayIndex, today: index === todayIndex };
  });
  const reviews = days.map(({ day, past }) => (past ? 0 : (input.reviews[day] ?? 0)));
  const most = Math.max(...reviews);
  const peakDay = most > 0 ? days[reviews.indexOf(most)]?.day : undefined;
  const peak = peakDay ? { day: peakDay, count: most } : null;

  const entries: TimelineEntry[] = [
    ...sessions.map((session): TimelineEntry => ({
      kind: 'session',
      id: `sesion-${session.id}`,
      day: session.day,
      days: session.days,
      session,
    })),
    ...(peak
      ? [
          {
            kind: 'peak' as const,
            id: 'repasos',
            day: peak.day,
            days: daysBetween(today, peak.day),
            count: peak.count,
          },
        ]
      : []),
    ...dates.map((date): TimelineEntry => ({
      kind: 'date',
      id: date.id,
      day: date.day,
      days: date.days,
      date,
    })),
  ].sort((a, b) => a.day.localeCompare(b.day));

  return {
    days,
    weeks: Array.from({ length: TIMELINE_DAYS / WEEK }, (_, week) => ({
      from: addDays(start, week * WEEK),
      to: addDays(start, week * WEEK + WEEK - 1),
    })),
    todayIndex,
    bars: dates
      .filter((date) => indexOf(date.day) < TIMELINE_DAYS)
      // El vencimiento va en la hora de este equipo, que puede ir un día atrás. Una barra no termina antes de hoy
      .map((date) => ({ id: date.id, index: Math.max(indexOf(date.day), todayIndex), date })),
    later: dates.filter((date) => indexOf(date.day) >= TIMELINE_DAYS),
    sessions: sessions.map((session) => {
      // El día va en hora de México. En una zona adelantada puede caer antes del lunes en que empieza la línea
      let first = indexOf(session.day);
      while (first < 0) first += WEEK;
      const indices: number[] = [];
      for (let index = first; index < TIMELINE_DAYS; index += WEEK) indices.push(index);
      return { session, indices };
    }),
    reviews,
    peak,
    entries,
  };
}
