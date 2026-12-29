// De dónde sale el número de evaluaciones. Se lee solo lo publicado y solo de qué cuelga cada cuestionario, y ante
// cualquier duda no se da ningún número
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { IDS } from '@/features/store/testFixtures';
import { loadPublishedQuizScopes, QUIZ_SCOPE_LIMIT } from './CourseCatalogQuizzes';

/** Un cliente de mentira que contesta lo que se le pida y guarda cómo se le preguntó */
function fakeCloud(answer: { data: unknown; error: unknown } | Error) {
  const limit = vi.fn(() =>
    answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer),
  );
  const gt = vi.fn(() => ({ limit }));
  const eq = vi.fn(() => ({ gt }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { cloud: { from } as unknown as SupabaseClient, from, select, eq, gt, limit };
}

const row = (patch: Record<string, string | null>) => ({
  lesson_id: null,
  block_id: null,
  subject_id: null,
  ...patch,
});

describe('loadPublishedQuizScopes', () => {
  it('lee de quizzes solo las tres columnas de alcance, solo lo publicado', async () => {
    const fake = fakeCloud({
      data: [row({ lesson_id: IDS.lesson1 }), row({ subject_id: IDS.subject })],
      error: null,
    });
    expect(await loadPublishedQuizScopes(fake.cloud)).toEqual([
      { lessonId: IDS.lesson1, blockId: null, subjectId: null },
      { lessonId: null, blockId: null, subjectId: IDS.subject },
    ]);
    expect(fake.from).toHaveBeenCalledWith('quizzes');
    expect(fake.select).toHaveBeenCalledWith('lesson_id, block_id, subject_id');
    expect(fake.eq).toHaveBeenCalledWith('status', 'published');
    // Uno publicado sin preguntas no cuenta como evaluación
    expect(fake.gt).toHaveBeenCalledWith('question_count', 0);
    expect(fake.limit).toHaveBeenCalledWith(QUIZ_SCOPE_LIMIT);
  });

  it('sin cuestionarios da una lista vacía, que sí es un dato', async () => {
    expect(await loadPublishedQuizScopes(fakeCloud({ data: [], error: null }).cloud)).toEqual([]);
  });

  it.each([
    ['un error del servidor', { data: null, error: { message: 'sin permiso' } }],
    ['una respuesta que no se entiende', { data: [{ lesson_id: 7 }], error: null }],
    [
      'una lista que pudo llegar cortada',
      {
        data: Array.from({ length: QUIZ_SCOPE_LIMIT }, () => row({ subject_id: IDS.subject })),
        error: null,
      },
    ],
    ['una caída de red', new Error('sin red')],
  ])('con %s no da ningún número', async (_name, answer) => {
    expect(await loadPublishedQuizScopes(fakeCloud(answer).cloud)).toBeNull();
  });
});
