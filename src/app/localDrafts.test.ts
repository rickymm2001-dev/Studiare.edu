// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { CALENDAR_PREFS_KEY_PREFIX } from '@/features/calendar/calendarPrefs';
import { LAST_LESSON_KEY_PREFIX } from '@/features/home/student/lastLesson';
import { NUDGE_STORAGE_KEY } from '@/features/invite/nudgeKey';
import { canShowNudge, dismissNudge } from '@/features/invite/nudgeStore';
import { DOUBTS_KEY_PREFIX } from '@/features/lesson/doubts';
import { LESSON_NOTE_KEY_PREFIX } from '@/features/lesson/noteDraftMemory';
import { DRAFT_PREFIXES, removeLocalDrafts } from './localDrafts';

beforeEach(() => {
  localStorage.clear();
});

describe('removeLocalDrafts', () => {
  it('quita respuestas a medias, dudas, notas sin agregar, la última clase y las preferencias del Calendario, y deja lo demás', () => {
    for (const prefix of [
      ...DRAFT_PREFIXES,
      DOUBTS_KEY_PREFIX,
      LESSON_NOTE_KEY_PREFIX,
      LAST_LESSON_KEY_PREFIX,
      CALENDAR_PREFS_KEY_PREFIX,
    ]) {
      localStorage.setItem(`${prefix}alguien`, 'algo');
    }
    localStorage.setItem('studiare.otra', 'se queda');
    removeLocalDrafts();
    expect(Object.keys(localStorage)).toEqual(['studiare.otra']);
  });

  it('no deja en el navegador qué cuenta cerró el aviso para invitar', () => {
    dismissNudge('cuenta-1', 1000);
    expect(canShowNudge('cuenta-1', 'card', 1001)).toBe(false);
    expect(localStorage.getItem(NUDGE_STORAGE_KEY)).toContain('cuenta-1');
    removeLocalDrafts();
    expect(localStorage.getItem(NUDGE_STORAGE_KEY)).toBeNull();
  });
});
