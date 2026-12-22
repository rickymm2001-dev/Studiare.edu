// Las piezas de cada día del Calendario (D-150). Qué entra, en qué orden y a dónde lleva Empezar ahora.
import { describe, expect, it } from 'vitest';
import type { SessionDone, StudyWeek } from '@/engines/studyCalendar';
import { t } from '@/i18n/es-MX';
import { isPregradoBuild } from '@/config/audience';
import { landingLaneText } from '@/i18n/lanes/landing';
import { itemsForDay, startTarget, studyDoneLines, type DayContext } from './dayItems';

const text = t.calendar;

const week: StudyWeek = {
  start: '2026-10-19',
  end: '2026-10-25',
  branch: 'pediatrics',
  simulatorSunday: '2026-10-25',
  simulatorNumber: 3,
  examWeek: false,
};

const session = (kind: SessionDone['kind'], items: number): SessionDone => ({
  day: '2026-10-24',
  kind,
  items,
  correct: 10,
  durationMs: 24 * 60_000,
  reason: 'completed',
});

const context: DayContext = {
  today: '2026-10-24',
  forecast: new Map([
    ['2026-10-24', { day: '2026-10-24', reviews: 38, newCards: 5 }],
    ['2026-10-27', { day: '2026-10-27', reviews: 44, newCards: 0 }],
    ['2026-10-20', { day: '2026-10-20', reviews: 9, newCards: 0 }],
  ]),
  activity: { '2026-10-24': { cards: 12 }, '2026-10-20': { cards: 7 }, '2026-10-30': { cards: 3 } },
  sessions: new Map([
    ['2026-10-24', [session('practice', 20), session('review', 12), session('exam', 0)]],
  ]),
  weeks: [week],
  examDate: '2027-09-13',
  challenges: new Map([['2026-10-25', [{ title: 'Cien preguntas' }]]]),
};

describe('itemsForDay', () => {
  it('las fechas que anotó el alumno van primero, con su nota', () => {
    const important = new Map([
      ['2026-10-24', [{ short: 'Parcial', title: 'Parcial de Bioquímica', note: 'Temas 1 a 4' }]],
    ]);
    const items = itemsForDay('2026-10-24', { ...context, important });
    expect(items[0]).toEqual({
      kind: 'important',
      short: 'Parcial',
      long: 'Parcial de Bioquímica',
      title: 'Parcial de Bioquímica',
      hint: 'Temas 1 a 4',
    });
    expect(items.slice(1)).toEqual(itemsForDay('2026-10-24', context));
    expect(itemsForDay('2026-10-27', { ...context, important })).toEqual(
      itemsForDay('2026-10-27', context),
    );
  });

  it('hoy junta lo hecho, lo programado y las sesiones, sin las de repaso ni las vacías', () => {
    const items = itemsForDay('2026-10-24', context);
    expect(items.map((item) => item.kind)).toEqual(['done', 'reviews', 'newCards', 'session']);
    expect(items[0]).toMatchObject({ short: text.done(12), title: text.doneLong(12) });
    expect(items[1]).toMatchObject({
      short: text.pills.reviews(38),
      long: text.forecastLong(38),
      hint: text.todayPlan.reviewsHint,
    });
    expect(items[3]).toMatchObject({
      short: 'Simulador 20',
      long: text.pills.sessionLong('practice', 20),
      hint: text.todayPlan.sessionHint(24),
    });
  });

  it('un día pasado no muestra proyección y uno futuro no muestra tarjetas hechas', () => {
    expect(itemsForDay('2026-10-20', context).map((item) => item.kind)).toEqual(['done']);
    expect(itemsForDay('2026-10-30', context).map((item) => item.kind)).toEqual([]);
    expect(itemsForDay('2026-10-27', context).map((item) => item.kind)).toEqual(['reviews']);
  });

  it('el domingo de simulador del plan, el examen y el reto de Party entran con su texto', () => {
    const sunday = itemsForDay('2026-10-25', context);
    expect(sunday.map((item) => item.kind)).toEqual(['planSimulator', 'party']);
    expect(sunday[0]).toMatchObject({ short: text.pills.planSimulator, long: text.simulatorLong });
    expect(sunday[1]).toMatchObject({
      short: text.pills.party,
      long: text.pills.partyLong('Cien preguntas'),
      title: 'Cien preguntas',
    });
    expect(itemsForDay('2027-09-13', context)).toEqual([
      {
        kind: 'exam',
        short: text.examShort,
        long: text.examLong,
        title: text.examLong,
        hint: null,
      },
    ]);
  });
});

describe('startTarget', () => {
  it('hoy con repasos lleva a Repasar, sin repasos al simulador y otro día no lleva a nada', () => {
    const today = itemsForDay('2026-10-24', context);
    expect(startTarget('2026-10-24', '2026-10-24', today, true)).toBe('review');
    expect(startTarget('2026-10-24', '2026-10-24', [], true)).toBe('simulatorSetup');
    expect(
      startTarget('2026-10-27', '2026-10-24', itemsForDay('2026-10-27', context), true),
    ).toBeNull();
  });

  it('sin simulador, hoy con repasos lleva a Repasar y sin repasos no lleva a nada', () => {
    const today = itemsForDay('2026-10-24', context);
    expect(startTarget('2026-10-24', '2026-10-24', today, false)).toBe('review');
    expect(startTarget('2026-10-24', '2026-10-24', [], false)).toBeNull();
    // Una sesión terminada sola no es un repaso pendiente
    const onlySessions = today.filter((item) => item.kind === 'session' || item.kind === 'done');
    expect(startTarget('2026-10-24', '2026-10-24', onlySessions, false)).toBeNull();
  });

  it('por omisión sigue a la audiencia de la construcción', () => {
    expect(startTarget('2026-10-24', '2026-10-24', [])).toBe(
      isPregradoBuild() ? null : 'simulatorSetup',
    );
  });
});

describe('lo que un día de pregrado dice que hiciste', () => {
  const day = landingLaneText.calendar.day;
  const study = {
    '2026-10-24': { lesson: true, quiz: false },
    '2026-10-20': { lesson: true, quiz: true },
    '2026-10-30': { lesson: true, quiz: true },
  };
  const pregradoContext: DayContext = { ...context, sessions: new Map(), study };

  it('una clase vista y un cuestionario enviado salen como algo hecho, después de las tarjetas', () => {
    const today = itemsForDay('2026-10-24', pregradoContext);
    expect(today.map((item) => item.kind)).toEqual(['done', 'done', 'reviews', 'newCards']);
    expect(today[1]).toMatchObject({ short: day.lessonShort, long: day.lessonLong, hint: null });
    const past = itemsForDay('2026-10-20', pregradoContext);
    expect(past.map((item) => item.title)).toEqual([
      text.doneLong(7),
      day.lessonLong,
      day.quizLong,
    ]);
    // Un día que todavía no llega no tiene nada hecho, diga lo que diga el dispositivo
    expect(itemsForDay('2026-10-30', pregradoContext)).toEqual([]);
    // Sin las marcas, como en el ENARM, no sale ninguna de las dos
    expect(itemsForDay('2026-10-20', context).map((item) => item.kind)).toEqual(['done']);
  });

  it('el detalle dice tarjetas, clase, cuestionario y minutos, sin hablar de preguntas ni de sesiones', () => {
    const lines = studyDoneLines({ cards: 12, focusMinutes: 25 }, { lesson: true, quiz: true });
    expect(lines).toEqual([day.cards(12), day.lesson, day.quiz, day.minutes(25)]);
    expect(lines.join(' ')).not.toMatch(/pregunta|sesi[oó]n|enarm|simulador/i);
    expect(day.cards(1)).toBe('Repasaste 1 tarjeta.');
    expect(day.minutes(1)).toBe('Estudiaste 1 minuto.');
  });

  it('un día con solo una clase, o solo un cuestionario, ya es un día con actividad', () => {
    expect(studyDoneLines(undefined, { lesson: true, quiz: false })).toEqual([day.lesson]);
    expect(studyDoneLines({ cards: 0, focusMinutes: 0 }, { lesson: false, quiz: true })).toEqual([
      day.quiz,
    ]);
    // Sin nada de eso no dice nada, y la pantalla puede decir que no hubo actividad
    expect(studyDoneLines({ cards: 0, focusMinutes: 0 }, undefined)).toEqual([]);
    expect(studyDoneLines(undefined, { lesson: false, quiz: false })).toEqual([]);
  });
});
