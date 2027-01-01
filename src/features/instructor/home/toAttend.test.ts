// La lista de Por atender y la palomita de verificado. Datos inventados
import { describe, expect, it } from 'vitest';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import type { HomeCourse, HomeProfile } from './homeData';
import { toAttend } from './toAttend';
import { isVerified } from './verified';

const text = panelHomeText.instructor.attend;
const FULL = { total: 3, published: 3, noMaterial: 0, drafts: 0, waiting: 0 };
const course = (id: string, more: Partial<HomeCourse> = {}): HomeCourse => ({
  id,
  slug: id,
  title: `Curso ${id}`,
  status: 'published',
  lessons: FULL,
  noPrice: false,
  ...more,
});
const list = (...courses: HomeCourse[]) => ({ courses, pricesUnread: false });
const profile = (
  more: Partial<NonNullable<HomeProfile['profile']>> | null,
  requests = { bio: false, photo: false },
): HomeProfile => ({
  requests,
  profile:
    more === null
      ? null
      : ({
          bioState: 'approved',
          photoState: 'approved',
          photoPath: 'foto',
          published: true,
          ...more,
        } as NonNullable<HomeProfile['profile']>),
});

describe('toAttend', () => {
  it('con todo en orden no hay nada', () => {
    expect(toAttend(list(course('a')), profile({}))).toEqual({ mine: [], waiting: [], unread: [] });
    expect(toAttend(list(), null)).toEqual({ mine: [], waiting: [], unread: [] });
  });

  it('primero lo que le pidieron, luego lo que falta subir y al final los borradores', () => {
    const { mine } = toAttend(
      list(
        course('a', { lessons: { ...FULL, drafts: 2 } }),
        course('b', { lessons: { ...FULL, noMaterial: 1 } }),
        course('c', { status: 'draft', lessons: { ...FULL, total: 0, published: 0 } }),
      ),
      profile({}, { bio: true, photo: true }),
    );
    expect(mine.map((item) => item.title)).toEqual([
      instructorsLaneText.board.requestedBoth,
      text.noMaterial(1),
      text.noLessons,
      text.drafts(2),
    ]);
    expect(mine.every((item) => item.action !== null)).toBe(true);
    expect(new Set(mine.map((item) => item.key)).size).toBe(mine.length);
  });

  it('lo que espera al administrador va aparte y sin botón', () => {
    const { mine, waiting } = toAttend(
      list(
        course('a', { noPrice: true, lessons: { ...FULL, waiting: 2 } }),
        course('b', { status: 'pending' }),
      ),
      profile({ bioState: 'review' }),
    );
    expect(mine).toEqual([]);
    expect(waiting.map((item) => [item.title, item.detail])).toEqual([
      [text.profileReview, text.profile],
      [text.waitingLessons(2), 'Curso a'],
      [text.waitingCourse, 'Curso b'],
      [text.noPrice, 'Curso a'],
    ]);
  });

  it('un curso escondido no pide nada, y uno que no se pudo leer se dice', () => {
    const result = toAttend(
      list(
        course('a', { status: 'hidden', lessons: { ...FULL, noMaterial: 3 } }),
        course('b', { lessons: null }),
      ),
      null,
    );
    expect(result).toEqual({ mine: [], waiting: [], unread: ['Curso b'] });
  });

  it('sin perfil todavía, lo invita a armarlo', () => {
    expect(toAttend(list(), profile(null)).mine).toMatchObject([
      { title: instructorsLaneText.board.none, to: '/instructor/perfil' },
    ]);
  });
});

describe('isVerified', () => {
  it('pide la página publicada y la semblanza y la foto aprobadas', () => {
    expect(isVerified(profile({}).profile)).toBe(true);
    for (const more of [
      { published: false },
      { bioState: 'review' as const },
      { photoState: 'hidden' as const },
      { photoPath: null },
    ]) {
      expect(isVerified(profile(more).profile)).toBe(false);
    }
    expect(isVerified(null)).toBe(false);
  });
});
