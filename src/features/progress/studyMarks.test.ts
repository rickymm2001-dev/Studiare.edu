// @vitest-environment jsdom
// Marcas de estudio de la racha. Solo se agregan, van por cuenta y se leen por día de estudio
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { recordQuizScore } from '../quiz/localQuizScores';
import {
  readStudyDays,
  readStudyMarks,
  recordStudyMark,
  SAME_MARK_MS,
  recordStudyMarks,
} from './studyMarks';

const KEY = 'studiare.estudio.marcas.v1';
const ZONE = 'America/Merida';
const at = (iso: string) => Date.parse(iso);

afterEach(() => {
  usePreferences.setState(DEFAULT_PREFERENCES);
  localStorage.clear();
});

describe('marcas de estudio', () => {
  it('agrega marcas por cuenta y no toca las de otra', () => {
    expect(recordStudyMark('U1', 'lesson', at('2027-01-11T18:00:00Z'))).toBe(true);
    expect(recordStudyMark('U2', 'quiz', at('2027-01-11T19:00:00Z'))).toBe(true);
    expect(readStudyMarks('U1')).toEqual([{ kind: 'lesson', at: at('2027-01-11T18:00:00Z') }]);
    expect(readStudyMarks('U2')).toEqual([{ kind: 'quiz', at: at('2027-01-11T19:00:00Z') }]);
    expect(readStudyMarks('U3')).toEqual([]);
  });

  it('solo se agregan. Lo ya guardado queda igual y en su orden', () => {
    const first = at('2027-01-11T18:00:00Z');
    recordStudyMark('U1', 'lesson', first);
    const before = localStorage.getItem(KEY) ?? '';
    recordStudyMark('U1', 'quiz', first + 1000);
    recordStudyMark('U1', 'lesson', first + SAME_MARK_MS);
    const marks = readStudyMarks('U1');
    expect(marks).toHaveLength(3);
    expect(marks[0]).toEqual((JSON.parse(before) as Record<string, unknown[]>).U1?.[0]);
    expect(marks.map((mark) => mark.kind)).toEqual(['lesson', 'quiz', 'lesson']);
  });

  it('una marca del mismo tipo a pocos minutos no se repite', () => {
    const first = at('2027-01-11T18:00:00Z');
    expect(recordStudyMark('U1', 'lesson', first)).toBe(true);
    expect(recordStudyMark('U1', 'lesson', first + SAME_MARK_MS - 1)).toBe(false);
    expect(recordStudyMark('U1', 'lesson', first)).toBe(false);
    // De otro tipo sí entra
    expect(recordStudyMark('U1', 'quiz', first)).toBe(true);
    expect(readStudyMarks('U1')).toHaveLength(2);
  });

  it('sin cuenta o con un momento roto no guarda nada', () => {
    expect(recordStudyMark('', 'lesson')).toBe(false);
    expect(recordStudyMark('U1', 'lesson', Number.NaN)).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('avisa a la página al agregar, para que Progreso se actualice', () => {
    const heard = vi.fn();
    window.addEventListener('studiare:estudio', heard);
    recordStudyMark('U1', 'quiz');
    recordStudyMark('U1', 'quiz');
    window.removeEventListener('studiare:estudio', heard);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('lo guardado roto se lee como vacío, y las marcas mal formadas se saltan', () => {
    localStorage.setItem(KEY, '{roto');
    expect(readStudyMarks('U1')).toEqual([]);
    localStorage.setItem(
      KEY,
      JSON.stringify({
        U1: [{ kind: 'lesson', at: 5 }, { kind: 'otra', at: 6 }, { kind: 'quiz' }, null, 7],
        U2: 'no es lista',
      }),
    );
    expect(readStudyMarks('U1')).toEqual([{ kind: 'lesson', at: 5 }]);
    expect(readStudyMarks('U2')).toEqual([]);
    localStorage.setItem(KEY, '[1,2]');
    expect(readStudyMarks('U1')).toEqual([]);
  });

  it('sin almacenamiento no falla', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('lleno');
    });
    expect(recordStudyMark('U1', 'lesson')).toBe(false);
  });
});

describe('varias marcas a la vez', () => {
  it('entran en una sola escritura, con un solo aviso, y dice cuántas entraron', () => {
    const heard = vi.fn();
    const write = vi.spyOn(Storage.prototype, 'setItem');
    window.addEventListener('studiare:estudio', heard);
    const added = recordStudyMarks('U1', [
      { kind: 'lesson', at: at('2027-01-10T18:00:00Z') },
      { kind: 'lesson', at: at('2027-01-11T18:00:00Z') },
      // Repetida y rota. No entran
      { kind: 'lesson', at: at('2027-01-11T18:05:00Z') },
      { kind: 'lesson', at: Number.NaN },
    ]);
    window.removeEventListener('studiare:estudio', heard);
    expect(added).toBe(2);
    expect(write).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(readStudyMarks('U1')).toHaveLength(2);
    write.mockRestore();
  });

  it('si ninguna es nueva no escribe ni avisa', () => {
    recordStudyMark('U1', 'lesson', at('2027-01-10T18:00:00Z'));
    const heard = vi.fn();
    const write = vi.spyOn(Storage.prototype, 'setItem');
    window.addEventListener('studiare:estudio', heard);
    expect(recordStudyMarks('U1', [{ kind: 'lesson', at: at('2027-01-10T18:01:00Z') }])).toBe(0);
    expect(recordStudyMarks('U1', [])).toBe(0);
    expect(recordStudyMarks('', [{ kind: 'quiz', at: 5 }])).toBe(0);
    window.removeEventListener('studiare:estudio', heard);
    expect(write).not.toHaveBeenCalled();
    expect(heard).not.toHaveBeenCalled();
    write.mockRestore();
  });
});

describe('días de estudio', () => {
  it('junta las marcas por día de estudio con la zona del alumno', () => {
    recordStudyMark('U1', 'lesson', at('2027-01-11T18:00:00Z'));
    recordStudyMark('U1', 'quiz', at('2027-01-11T23:00:00Z'));
    // Las 3 a. m. de Mérida del día 13 todavía son el día 12 de estudio
    recordStudyMark('U1', 'lesson', at('2027-01-13T09:00:00Z'));
    expect(readStudyDays('U1', ZONE)).toEqual({
      '2027-01-11': { lesson: true, quiz: true },
      '2027-01-12': { lesson: true, quiz: false },
    });
  });

  it('suma el último envío de cada cuestionario que ya guardaba el dispositivo', () => {
    usePreferences.setState({ sessionUserId: 'U1' });
    recordQuizScore('Q1', 80, at('2027-01-09T18:00:00Z'));
    recordQuizScore('Q2', null, at('2027-01-10T18:00:00Z'));
    recordStudyMark('U1', 'lesson', at('2027-01-10T19:00:00Z'));
    expect(readStudyDays('U1', ZONE)).toEqual({
      '2027-01-09': { lesson: false, quiz: true },
      '2027-01-10': { lesson: true, quiz: true },
    });
  });

  it('los cuestionarios de otra cuenta no suman', () => {
    usePreferences.setState({ sessionUserId: 'U2' });
    recordQuizScore('Q1', 80, at('2027-01-09T18:00:00Z'));
    expect(readStudyDays('U1', ZONE)).toEqual({});
  });

  it('sin cuenta no hay días', () => {
    recordQuizScore('Q1', 80, at('2027-01-09T18:00:00Z'));
    expect(readStudyDays('', ZONE)).toEqual({});
  });
});
