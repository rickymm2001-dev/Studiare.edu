// Cuentas de la pantalla de inicio. Qué se puede retomar según lo que dice el servidor y lo guardado en el dispositivo,
// y los formatos de calificación, minutos y fecha
import { describe, expect, it } from 'vitest';
import type { QuizOverview } from '@/data/catalog/quizzes';
import type { StoredQuizDraft } from './quizDraftStore';
import { attemptDate, dayDate, limitMinutes, resumeState, roundScore } from './quizHistory';

const ATTEMPT = 'inicio-uno';
const overview = (extra: Partial<QuizOverview> = {}): QuizOverview => ({
  quiz: { id: 'q', title: 'Repaso', timeLimitSeconds: null, questionCount: 5 },
  course: null,
  open: null,
  attemptCount: 0,
  bestScore: null,
  attempts: [],
  historyLoaded: true,
  accountId: 'cuenta',
  source: 'server',
  ...extra,
});
const TIMED = { id: 'q', title: 'Repaso', timeLimitSeconds: 600, questionCount: 5 };
const stored = (extra: Partial<StoredQuizDraft> = {}): StoredQuizDraft => ({
  attemptId: null,
  deadline: null,
  answers: { q1: 'a', q2: ['a'] },
  savedAt: 5000,
  ...extra,
});

describe('qué se puede retomar', () => {
  it('sin nada guardado y sin intento corriendo, nada', () => {
    expect(resumeState(overview(), null, 0)).toEqual({ kind: 'none' });
  });

  it('sin tiempo y con respuestas guardadas, dice cuántas y de cuándo', () => {
    expect(resumeState(overview(), stored(), 0)).toEqual({
      kind: 'answers',
      count: 2,
      savedAt: 5000,
    });
  });

  it('sin tiempo y con un borrador vacío, nada', () => {
    expect(resumeState(overview(), stored({ answers: { q1: '', q2: [] } }), 0)).toEqual({
      kind: 'none',
    });
  });

  it('si el cuestionario ahora tiene tiempo, lo guardado sin tiempo no se ofrece', () => {
    expect(resumeState(overview({ quiz: TIMED }), stored(), 0)).toEqual({ kind: 'none' });
  });

  it('con un intento corriendo en el servidor usa su reloj y cuenta lo guardado de ese inicio', () => {
    const open = { attemptId: ATTEMPT, secondsLeft: 80 };
    expect(resumeState(overview({ quiz: TIMED, open }), stored({ attemptId: ATTEMPT }), 0)).toEqual(
      { kind: 'running', secondsLeft: 80, savedCount: 2, estimated: false },
    );
    // Lo guardado de otro inicio, o sin tiempo, no cuenta
    expect(resumeState(overview({ quiz: TIMED, open }), stored({ attemptId: 'otro' }), 0)).toEqual({
      kind: 'running',
      secondsLeft: 80,
      savedCount: 0,
      estimated: false,
    });
    expect(resumeState(overview({ quiz: TIMED, open }), null, 0)).toEqual({
      kind: 'running',
      secondsLeft: 80,
      savedCount: 0,
      estimated: false,
    });
  });

  it('si el servidor dice que no hay intento corriendo, lo guardado con tiempo ya es de un intento cerrado', () => {
    const draft = stored({ attemptId: ATTEMPT, deadline: 90_000 });
    expect(resumeState(overview({ quiz: TIMED }), draft, 10_000)).toEqual({ kind: 'none' });
  });

  it('sin las funciones nuevas en la base, estima con el reloj del dispositivo mientras no se acabe', () => {
    const direct = overview({ quiz: TIMED, source: 'direct' });
    const draft = stored({ attemptId: ATTEMPT, deadline: 90_500 });
    expect(resumeState(direct, draft, 10_000)).toEqual({
      kind: 'running',
      secondsLeft: 81,
      savedCount: 2,
      estimated: true,
    });
    // Ya se acabó, o no se sabe cuándo se acaba
    expect(resumeState(direct, draft, 90_500)).toEqual({ kind: 'none' });
    expect(resumeState(direct, stored({ attemptId: ATTEMPT }), 10_000)).toEqual({ kind: 'none' });
  });

  it('sin la vitrina del cuestionario igual ofrece las respuestas guardadas sin tiempo', () => {
    expect(resumeState(overview({ quiz: null, source: 'direct' }), stored(), 0)).toEqual({
      kind: 'answers',
      count: 2,
      savedAt: 5000,
    });
  });
});

describe('formatos', () => {
  it('redondea la calificación y respeta la que no existe', () => {
    expect(roundScore(90.5)).toBe(91);
    expect(roundScore(66.66)).toBe(67);
    expect(roundScore(0)).toBe(0);
    expect(roundScore(null)).toBeNull();
  });

  it('pasa el límite a minutos, al menos uno', () => {
    expect(limitMinutes(600)).toBe(10);
    expect(limitMinutes(90)).toBe(2);
    expect(limitMinutes(20)).toBe(1);
  });

  it('escribe la fecha de un intento en español de México, con hora', () => {
    const iso = new Date(2027, 0, 20, 10, 5).toISOString();
    const written = attemptDate(iso);
    expect(written).toContain('20 de enero de 2027');
    expect(written).toMatch(/10:05/);
    expect(attemptDate('no es fecha')).toBe('');
  });

  it('escribe solo el día, de un texto o de milisegundos', () => {
    const date = new Date(2027, 0, 20, 10, 5);
    expect(dayDate(date.toISOString())).toBe('20 de enero de 2027');
    expect(dayDate(date.getTime())).toBe('20 de enero de 2027');
    expect(dayDate('no es fecha')).toBe('');
  });
});
