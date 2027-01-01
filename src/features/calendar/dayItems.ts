// Lo que cada día del Calendario muestra (D-150). Funciones puras que juntan la proyección de repasos,
// las tarjetas hechas, las sesiones terminadas, el plan por semanas, el examen y los retos de Party
// en una lista de piezas con su texto corto para la píldora, su texto completo para el lector de
// pantalla y su título para el detalle del día. Nada se inventa. Cada pieza sale de un dato real.
// En pregrado un día también cuenta con una clase vista o un cuestionario enviado, que salen de las marcas de
// estudio de este dispositivo (study), y no habla de preguntas ni de sesiones, que son del ENARM.
import { isPregradoBuild } from '@/config/audience';
import type { DayLoad } from '@/engines/fsrs';
import type { StudySignals } from '@/engines/streak';
import type { SessionDone, StudyWeek } from '@/engines/studyCalendar';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';

const text = t.calendar;
const studyText = landingLaneText.calendar.day;

export type DayItemKind =
  'important' | 'done' | 'reviews' | 'newCards' | 'session' | 'planSimulator' | 'exam' | 'party';

export interface DayItem {
  kind: DayItemKind;
  /** Para la píldora de la rejilla */
  short: string;
  /** Para el nombre accesible del día */
  long: string;
  /** Para el título del detalle y el plan de hoy */
  title: string;
  /** La segunda línea del plan de hoy */
  hint: string | null;
}

export interface DayContext {
  today: string;
  /** La carga proyectada por día, de hoy en adelante */
  forecast: ReadonlyMap<string, DayLoad>;
  /** Las tarjetas hechas por día */
  activity: Readonly<Record<string, { cards: number }>>;
  /** Las sesiones terminadas por día */
  sessions: ReadonlyMap<string, readonly SessionDone[]>;
  weeks: readonly StudyWeek[];
  /** null cuando la construcción no tiene examen, como en pregrado */
  examDate: string | null;
  /** Los retos de Party por el día en que terminan */
  challenges: ReadonlyMap<string, readonly { title: string }[]>;
  /** Si hubo clase vista o cuestionario enviado cada día, en pregrado. Sin él no se pinta ninguna de las dos */
  study?: Readonly<Record<string, StudySignals>>;
  /** Las fechas que el alumno anotó, por día. Solo con la bandera studentDates */
  important?: ReadonlyMap<string, readonly ImportantDay[]>;
}

/** Una fecha del alumno, con sus textos ya armados */
export interface ImportantDay {
  /** «Parcial» */
  short: string;
  /** «Parcial de Bioquímica» */
  title: string;
  /** Lo mismo con su hora y si ya se hizo, para el lector de pantalla. Sin él va el título */
  long?: string;
  /** La nota, o null si no tiene */
  note: string | null;
}

/** Las piezas de un día, en el orden en que se pintan. Las fechas del alumno, lo hecho y después lo programado */
export function itemsForDay(day: string, context: DayContext): DayItem[] {
  const items: DayItem[] = (context.important?.get(day) ?? []).map((date) => ({
    kind: 'important',
    short: date.short,
    long: date.long ?? date.title,
    title: date.title,
    hint: date.note,
  }));
  const cards = context.activity[day]?.cards ?? 0;
  if (day <= context.today && cards > 0) {
    items.push({
      kind: 'done',
      short: text.done(cards),
      long: text.doneLong(cards),
      title: text.doneLong(cards),
      hint: null,
    });
  }
  const signals = context.study?.[day];
  if (day <= context.today && signals) {
    for (const kind of ['lesson', 'quiz'] as const) {
      if (!signals[kind]) continue;
      items.push({
        kind: 'done',
        short: studyText[`${kind}Short`],
        long: studyText[`${kind}Long`],
        title: studyText[`${kind}Long`],
        hint: null,
      });
    }
  }
  const planned = context.forecast.get(day);
  if (day >= context.today && planned) {
    if (planned.reviews > 0) {
      items.push({
        kind: 'reviews',
        short: text.pills.reviews(planned.reviews),
        long: text.forecastLong(planned.reviews),
        title: text.pills.reviews(planned.reviews),
        hint: text.todayPlan.reviewsHint,
      });
    }
    if (planned.newCards > 0) {
      items.push({
        kind: 'newCards',
        short: text.pills.newCards(planned.newCards),
        long: text.pills.newCards(planned.newCards),
        title: text.pills.newCards(planned.newCards),
        hint: text.todayPlan.newCardsHint,
      });
    }
  }
  for (const session of context.sessions.get(day) ?? []) {
    // Las sesiones de repaso ya se cuentan en las tarjetas hechas
    if (session.kind === 'review' || session.items <= 0) continue;
    items.push({
      kind: 'session',
      short: text.pills.session(session.kind, session.items),
      long: text.pills.sessionLong(session.kind, session.items),
      title: text.pills.sessionLong(session.kind, session.items),
      hint: text.todayPlan.sessionHint(Math.round(session.durationMs / 60_000)),
    });
  }
  const week = context.weeks.find((item) => day >= item.start && day <= item.end);
  if (week?.simulatorSunday === day) {
    items.push({
      kind: 'planSimulator',
      short: text.pills.planSimulator,
      long: text.simulatorLong,
      title: text.simulatorLong,
      hint: text.todayPlan.planHint,
    });
  }
  if (context.examDate !== null && context.examDate === day) {
    items.push({
      kind: 'exam',
      short: text.examShort,
      long: text.examLong,
      title: text.examLong,
      hint: null,
    });
  }
  for (const challenge of context.challenges.get(day) ?? []) {
    items.push({
      kind: 'party',
      short: text.pills.party,
      long: text.pills.partyLong(challenge.title),
      title: challenge.title,
      hint: text.todayPlan.partyHint,
    });
  }
  return items;
}

/**
 * Lo que el alumno de pregrado hizo en un día, una línea por cosa. Tarjetas repasadas, clase vista, cuestionario
 * enviado y minutos de estudio. Vacío si no hay nada de eso, y entonces el día sí puede decir que no hubo actividad
 */
export function studyDoneLines(
  activity: { cards: number; focusMinutes: number } | undefined,
  signals: StudySignals | undefined,
): string[] {
  const lines: string[] = [];
  if (activity && activity.cards > 0) lines.push(studyText.cards(activity.cards));
  if (signals?.lesson) lines.push(studyText.lesson);
  if (signals?.quiz) lines.push(studyText.quiz);
  if (activity && activity.focusMinutes > 0) lines.push(studyText.minutes(activity.focusMinutes));
  return lines;
}

/**
 * A dónde lleva Empezar ahora. Con repasos pendientes a Repasar, si no al simulador. null fuera de hoy. Pregrado no
 * tiene simulador, así que sin repasos no hay a dónde ir y el botón no sale
 */
export function startTarget(
  day: string,
  today: string,
  items: readonly DayItem[],
  hasSimulator = !isPregradoBuild(),
): 'review' | 'simulatorSetup' | null {
  if (day !== today) return null;
  if (items.some((item) => item.kind === 'reviews' || item.kind === 'newCards')) return 'review';
  return hasSimulator ? 'simulatorSetup' : null;
}
