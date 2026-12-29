// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { LAST_LESSON_KEY_PREFIX } from '@/features/home/student/lastLesson';
import { DOUBTS_KEY_PREFIX } from '@/features/lesson/doubts';
import { DRAFT_PREFIXES, removeLocalDrafts } from './localDrafts';

beforeEach(() => {
  localStorage.clear();
});

describe('removeLocalDrafts', () => {
  it('quita respuestas a medias, dudas y la última clase, y deja lo demás', () => {
    for (const prefix of [...DRAFT_PREFIXES, DOUBTS_KEY_PREFIX, LAST_LESSON_KEY_PREFIX]) {
      localStorage.setItem(`${prefix}alguien`, 'algo');
    }
    localStorage.setItem('studiare.otra', 'se queda');
    removeLocalDrafts();
    expect(Object.keys(localStorage)).toEqual(['studiare.otra']);
  });
});
