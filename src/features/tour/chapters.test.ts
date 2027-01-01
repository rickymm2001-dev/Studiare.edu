// @vitest-environment jsdom
// Los capítulos del recorrido de pregrado, lo que se recuerda de cada uno y dónde se retoma
import { beforeEach, describe, expect, it } from 'vitest';
import { tourTexts } from '@/i18n/tour';
import {
  CHAPTER_IDS,
  CHAPTER_STEPS,
  markChapterSeen,
  nextChapter,
  readProgress,
  saveResume,
} from './chapters';
import { TOUR_STORAGE_KEY, markTourPending, readTourState } from './steps';
import { markTourHandled } from './tourState';

beforeEach(() => {
  localStorage.clear();
});

describe('capítulos', () => {
  it('ninguno está vacío y cada paso tiene sus textos', () => {
    expect([...CHAPTER_IDS]).toEqual(['basics', 'lesson', 'review']);
    for (const id of ['lesson', 'review'] as const) {
      const keys = CHAPTER_STEPS[id].map((step) => step.key);
      expect(keys.length).toBeGreaterThan(0);
      expect(Object.keys(tourTexts.chapters.steps[id])).toEqual(keys);
    }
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
    expect(nextChapter(['review'], 'review')).toBe('basics');
    expect(nextChapter([...CHAPTER_IDS], 'review')).toBeNull();
  });
});
