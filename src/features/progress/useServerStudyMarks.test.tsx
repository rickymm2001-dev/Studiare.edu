// @vitest-environment jsdom
// Lo visto en otro dispositivo, según el servidor, se copia como marca de clase vista de este dispositivo
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LessonProgressEntry, LessonProgressResult } from '@/data/catalog/lessonProgress';
import { MIN_LESSON_SECONDS, readStudyDays, readStudyMarks } from './studyMarks';
import {
  lessonMarksFromProgress,
  useServerStudyMarks,
  type LoadLessonProgressFn,
} from './useServerStudyMarks';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const entry = (
  lessonId: string,
  patch: Partial<LessonProgressEntry> = {},
): LessonProgressEntry => ({
  lessonId,
  watchedSeconds: 600,
  watchedPercent: 50,
  seenMarked: false,
  lastWatchedAt: '2027-01-11T18:00:00+00:00',
  ...patch,
});
const reply = (...entries: LessonProgressEntry[]): LessonProgressResult => ({
  ok: true,
  progress: new Map(entries.map((item) => [item.lessonId, item])),
});

function Probe({ viewerId, load }: { viewerId: string; load: LoadLessonProgressFn }) {
  useServerStudyMarks(viewerId, load);
  return null;
}

describe('lessonMarksFromProgress', () => {
  it('toma el último aviso de cada clase con reproducción suficiente', () => {
    const marks = lessonMarksFromProgress(
      reply(
        entry('a'),
        entry('b', {
          lastWatchedAt: '2027-01-12T20:00:00+00:00',
          watchedSeconds: MIN_LESSON_SECONDS,
        }),
      ),
    );
    expect(marks).toEqual([
      { kind: 'lesson', at: Date.parse('2027-01-11T18:00:00Z') },
      { kind: 'lesson', at: Date.parse('2027-01-12T20:00:00Z') },
    ]);
  });

  it('no cuenta una clase que solo se marcó como vista, ni una con muy poco reproducido', () => {
    const marks = lessonMarksFromProgress(
      reply(
        entry('a', { seenMarked: true, lastWatchedAt: null, watchedSeconds: 0 }),
        entry('b', { watchedSeconds: MIN_LESSON_SECONDS - 1 }),
        entry('c', { lastWatchedAt: 'no es fecha' }),
      ),
    );
    expect(marks).toEqual([]);
  });

  it('si el servidor no contesta bien no hay marcas', () => {
    expect(lessonMarksFromProgress({ ok: false, reason: 'unavailable' })).toEqual([]);
    expect(lessonMarksFromProgress({ ok: false, reason: 'failed' })).toEqual([]);
  });
});

describe('useServerStudyMarks', () => {
  it('copia lo que dice el servidor a las marcas de la cuenta, sin repetir al volver a abrir', async () => {
    const load = vi.fn<LoadLessonProgressFn>(() =>
      Promise.resolve(
        reply(entry('a'), entry('b', { lastWatchedAt: '2027-01-13T02:00:00+00:00' })),
      ),
    );
    const first = render(<Probe viewerId="U1" load={load} />);
    await vi.waitFor(() => {
      expect(readStudyMarks('U1')).toHaveLength(2);
    });
    expect(readStudyDays('U1', 'America/Merida')).toEqual({
      '2027-01-11': { lesson: true, quiz: false },
      '2027-01-12': { lesson: true, quiz: false },
    });
    first.unmount();
    render(<Probe viewerId="U1" load={load} />);
    await vi.waitFor(() => {
      expect(load).toHaveBeenCalledTimes(2);
    });
    await Promise.resolve();
    expect(readStudyMarks('U1')).toHaveLength(2);
    expect(readStudyMarks('U2')).toEqual([]);
  });

  it('sin cuenta no pregunta, y un servidor que falla no rompe nada', async () => {
    const load = vi.fn<LoadLessonProgressFn>(() => Promise.reject(new Error('sin red')));
    render(<Probe viewerId="" load={load} />);
    expect(load).not.toHaveBeenCalled();
    render(<Probe viewerId="U1" load={load} />);
    await vi.waitFor(() => {
      expect(load).toHaveBeenCalledTimes(1);
    });
    await Promise.resolve();
    expect(readStudyMarks('U1')).toEqual([]);
  });
});
