import { describe, expect, it } from 'vitest';
import type { TreeBlock, TreeLesson } from '@/data/instructor/instructorApi';
import { courseProgress, minutesOf, missesVideo, unitCounts, unitsToOpen } from './courseProgress';
import { dropIndex, shiftOf } from './reorder';

let serial = 0;
const lesson = (over: Partial<TreeLesson> = {}): TreeLesson => {
  serial += 1;
  return {
    id: `c${String(serial)}`,
    title: `Clase ${String(serial)}`,
    status: 'published',
    durationSeconds: null,
    assetCount: 1,
    quizCount: 0,
    hasVideo: true,
    videoPending: false,
    fileCount: 0,
    ...over,
  };
};
const unit = (lessons: TreeLesson[], over: Partial<TreeBlock> = {}): TreeBlock => {
  serial += 1;
  return {
    id: `u${String(serial)}`,
    title: `Unidad ${String(serial)}`,
    description: '',
    status: 'published',
    lessons,
    ...over,
  };
};
const noVideo = { hasVideo: false, videoPending: false } as const;

describe('cómo va un curso', () => {
  it('cuenta cada clase una sola vez, en su estado, y quita lo que no hay', () => {
    const progress = courseProgress({
      blocks: [
        unit([lesson(), lesson(), lesson({ status: 'pending' })]),
        unit([lesson({ status: 'draft' }), lesson({ status: 'draft', ...noVideo })]),
      ],
    });
    expect(progress).toMatchObject({ units: 2, lessons: 5 });
    expect(progress.shares).toEqual([
      { share: 'published', count: 2 },
      { share: 'pending', count: 1 },
      { share: 'draft', count: 2 },
    ]);
    // La leyenda sale de aquí mismo, así que nunca suma más que las clases que hay. Las que no tienen video van aparte
    expect(progress.shares.reduce((sum, { count }) => sum + count, 0)).toBe(progress.lessons);
    expect(progress.missing).toBe(1);
  });

  it('a una publicada sin video también le falta, y sigue contando como publicada', () => {
    const progress = courseProgress({ blocks: [unit([lesson(noVideo)])] });
    expect(progress.shares).toEqual([{ share: 'published', count: 1 }]);
    expect(progress.missing).toBe(1);
    expect(progress.unfinished.map(({ why }) => why)).toEqual(['missing']);
  });

  it('mientras su video se sube no cuenta como que le falta, pero sigue por terminar', () => {
    const one = lesson({ status: 'draft', ...noVideo });
    const other = lesson({ status: 'draft', ...noVideo });
    const ready = lesson();
    const progress = courseProgress(
      { blocks: [unit([one, other, ready])] },
      new Set([one.id, ready.id]),
    );
    expect(progress.missing).toBe(1);
    expect(progress.unfinished.map(({ why }) => why)).toEqual(['uploading', 'missing']);
  });

  it('lo que falta sale en el orden del curso y con su motivo', () => {
    const waiting = lesson({ status: 'pending' });
    const draft = lesson({ status: 'draft' });
    const bare = lesson({ status: 'draft', ...noVideo });
    const first = unit([lesson(), draft]);
    const second = unit([bare, waiting, lesson({ status: 'hidden' })]);
    expect(
      courseProgress({ blocks: [first, second] }).unfinished.map(({ lesson: one, unitId, why }) => [
        one.id,
        unitId,
        why,
      ]),
    ).toEqual([
      [draft.id, first.id, 'draft'],
      [bare.id, second.id, 'missing'],
      [waiting.id, second.id, 'pending'],
    ]);
  });

  it('con todo publicado no falta nada, y un curso vacío no inventa tramos', () => {
    expect(courseProgress({ blocks: [unit([lesson()])] }).unfinished).toEqual([]);
    expect(courseProgress({ blocks: [] })).toEqual({
      units: 0,
      lessons: 0,
      shares: [],
      missing: 0,
      unfinished: [],
    });
  });

  it('solo dice que falta un video cuando el servidor lo dice', () => {
    expect(missesVideo(lesson({ status: 'draft', ...noVideo }))).toBe(true);
    // Se está procesando o espera que se confirme
    expect(missesVideo(lesson({ status: 'draft', hasVideo: false, videoPending: true }))).toBe(
      false,
    );
    // Un servidor que todavía no manda los campos
    const old = lesson({
      status: 'draft',
      assetCount: 0,
      hasVideo: undefined,
      videoPending: undefined,
      fileCount: undefined,
    });
    expect(missesVideo(old)).toBe(false);
    expect(courseProgress({ blocks: [unit([old])] }).missing).toBe(0);
    // Una escondida no está por terminarse
    expect(missesVideo(lesson({ status: 'hidden', ...noVideo }))).toBe(false);
  });
});

describe('las unidades', () => {
  it('cuentan sus clases y las publicadas', () => {
    expect(unitCounts(unit([lesson(), lesson({ status: 'draft' })]))).toEqual({
      lessons: 2,
      published: 1,
    });
  });

  it('con muchas llegan abiertas solo las que tienen algo pendiente o están vacías', () => {
    const done = [unit([lesson()]), unit([lesson()]), unit([lesson()])];
    const open = unit([lesson({ status: 'draft' })]);
    const empty = unit([]);
    expect(unitsToOpen({ blocks: [...done, open, empty] })).toEqual([open.id, empty.id]);
    expect(unitsToOpen({ blocks: done })).toEqual(done.map(({ id }) => id));
  });
});

describe('los minutos de una clase', () => {
  it('se redondean, nunca dicen cero y sin dato no se inventan', () => {
    expect(minutesOf({ durationSeconds: 1440 })).toBe(24);
    expect(minutesOf({ durationSeconds: 20 })).toBe(1);
    expect(minutesOf({ durationSeconds: 0 })).toBeNull();
    expect(minutesOf({ durationSeconds: null })).toBeNull();
  });
});

describe('arrastrar un renglón', () => {
  // Tres renglones de 40 con 4 de separación
  const slots = [0, 44, 88].map((top) => ({ top, height: 40 }));

  it('cambia de lugar al pasar la mitad del vecino', () => {
    expect(dropIndex(slots, 0, 0)).toBe(0);
    expect(dropIndex(slots, 0, 20)).toBe(0);
    expect(dropIndex(slots, 0, 30)).toBe(1);
    expect(dropIndex(slots, 0, 400)).toBe(2);
    expect(dropIndex(slots, 2, -30)).toBe(1);
    expect(dropIndex(slots, 2, -400)).toBe(0);
    expect(dropIndex(slots, 7, 10)).toBe(7);
  });

  it('los de en medio se hacen a un lado lo que mide el que se mueve', () => {
    expect([0, 1, 2].map((index) => shiftOf(slots, 0, 2, index))).toEqual([0, -44, -44]);
    expect([0, 1, 2].map((index) => shiftOf(slots, 2, 1, index))).toEqual([0, 44, 0]);
  });
});
