// @vitest-environment jsdom
// Los capítulos del recorrido de pregrado, lo que se recuerda de cada uno y dónde se retoma
import { beforeEach, describe, expect, it } from 'vitest';
import { tourTexts } from '@/i18n/tour';
import {
  CHAPTER_IDS,
  CHAPTER_STEPS,
  chapterPath,
  chapterSteps,
  markChapterSeen,
  nextChapter,
  readProgress,
  resumeIndex,
  saveResume,
  type TourDates,
} from './chapters';
import { TOUR_STORAGE_KEY, markTourPending, readTourState } from './steps';
import { markTourHandled } from './tourState';

const ON = { flag: () => true, credits: true, keyboard: true };

beforeEach(() => {
  localStorage.clear();
});

describe('capítulos', () => {
  it('ninguno está vacío y cada paso tiene sus textos', () => {
    expect([...CHAPTER_IDS]).toEqual([
      'basics',
      'lesson',
      'tools',
      'review',
      'calendar',
      'account',
    ]);
    for (const id of CHAPTER_IDS) {
      const keys = CHAPTER_STEPS[id].map((step) => step.key);
      expect(keys.length).toBeGreaterThan(0);
      expect(Object.keys(tourTexts.chapters.steps[id])).toEqual(keys);
    }
  });

  it('el Calendario solo enseña lo que esté encendido', () => {
    const keys = (dates: TourDates) =>
      chapterSteps('calendar', { ...ON, dates }).map((step) => step.key);
    expect(keys('off')).toEqual(['month', 'views', 'export']);
    expect(keys('basic')).toEqual(['month', 'addBasic', 'views', 'export']);
    expect(keys('rich')).toEqual(['month', 'add', 'color', 'instructor', 'viewsWeek', 'export']);
  });

  it('invitar sale solo con su bandera y promete créditos solo si se dan', () => {
    const keys = (on: string[], credits = true) =>
      chapterSteps('account', { ...ON, credits, flag: (flag) => on.includes(flag), dates: 'off' })
        .map((step) => step.key)
        .filter((key) => key.startsWith('invite'));
    expect(keys([])).toEqual([]);
    expect(keys(['inviteArea'])).toEqual(['invite']);
    expect(keys(['inviteArea', 'referralRewards'])).toEqual(['inviteRewards']);
    // Promotor, créditos apagados en el servidor o todavía sin saberse
    expect(keys(['inviteArea', 'referralRewards'], false)).toEqual(['invite']);
    expect(keys(['referralRewards'])).toEqual([]);
  });

  it('los atajos solo se enseñan donde hay teclado', () => {
    const has = (keyboard: boolean) =>
      chapterSteps('tools', { ...ON, keyboard, dates: 'off' }).some(
        (step) => step.key === 'shortcuts',
      );
    expect(has(true)).toBe(true);
    expect(has(false)).toBe(false);
  });

  it('lee el número de los avances de antes y prefiere la clave', () => {
    const steps = CHAPTER_STEPS.lesson;
    expect(resumeIndex({ chapter: 'lesson', step: 2 }, steps)).toBe(2);
    expect(resumeIndex({ chapter: 'lesson', step: 0, key: 'seen' }, steps)).toBe(3);
    expect(resumeIndex({ chapter: 'lesson', step: 99, key: 'otro' }, steps)).toBeNull();
  });

  it('cada paso con pantalla sabe a qué ruta ir', () => {
    const paths = CHAPTER_IDS.flatMap((id) => CHAPTER_STEPS[id])
      .filter((step) => step.screen)
      .map(chapterPath);
    expect(paths).toContain('/cursos');
    expect(paths).toContain('/mis-cursos');
    expect(paths).toContain('/apuntes?guia');
    expect(paths).not.toContain(null);
  });

  it('los textos no llevan dos puntos, exclamaciones ni atajos con Ctrl', () => {
    const { names, steps } = tourTexts.chapters;
    const prose = JSON.stringify([names, steps, tourTexts.chapters.intro]);
    expect(prose).not.toMatch(/[!¡]|[a-záéíóúñ]: |Ctrl/);
  });
});

describe('lo que se recuerda', () => {
  it('guarda dónde retomar y, al terminar, el capítulo queda visto sin punto de retomar', () => {
    saveResume('ana', 'lesson', 2);
    expect(readProgress('ana')).toEqual({ seen: [], at: { chapter: 'lesson', step: 2 } });
    markChapterSeen('ana', 'lesson');
    expect(readProgress('ana')).toEqual({ seen: ['lesson'] });
    markChapterSeen('ana', 'lesson');
    expect(readProgress('ana').seen).toEqual(['lesson']);
  });

  it('terminar un capítulo no borra dónde retomar otro', () => {
    saveResume('ana', 'review', 1);
    markChapterSeen('ana', 'basics');
    expect(readProgress('ana').at).toEqual({ chapter: 'review', step: 1 });
  });

  it('va en la misma clave y sobrevive a marcar y a dar por visto', () => {
    markTourPending('ana');
    saveResume('ana', 'review', 3);
    expect(readTourState().pending).toEqual(['ana']);
    markTourHandled('ana');
    markTourPending('beto');
    expect(localStorage.getItem(TOUR_STORAGE_KEY)).toContain('"chapters"');
    expect(readProgress('ana').at).toEqual({ chapter: 'review', step: 3 });
    expect(readProgress('beto')).toEqual({ seen: [] });
  });

  it('lo ilegible cuenta como nada', () => {
    localStorage.setItem(
      TOUR_STORAGE_KEY,
      JSON.stringify({ chapters: { ana: { seen: ['otro', 7], at: { chapter: 'x', step: -1 } } } }),
    );
    expect(readProgress('ana')).toEqual({ seen: [] });
  });

  it('sugiere el siguiente sin ver, dando la vuelta', () => {
    expect(nextChapter([])).toBe('basics');
    expect(nextChapter(['basics'], 'basics')).toBe('lesson');
    expect(nextChapter(['account'], 'account')).toBe('basics');
    expect(nextChapter([...CHAPTER_IDS], 'review')).toBeNull();
  });
});
