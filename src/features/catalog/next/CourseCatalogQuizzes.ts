// De dónde sale el número de evaluaciones de cada curso. La tabla quizzes tiene columnas de vitrina que anon ya lee
// (migración 20261217000001_course_quizzes.sql), solo de lo publicado y solo si su clase, su unidad o su materia se ven.
// Aquí se leen nada más las tres columnas que dicen de qué cuelga cada cuestionario, nunca preguntas ni respuestas, y
// se cuentan en CourseCatalogModel. Uno sin preguntas no cuenta. Con sesión, un instructor vería también sus borradores, así que se filtra por
// publicado. Si la lectura falla, no se entiende o pudo llegar cortada, devuelve null y la tarjeta no dice ningún número
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { cloudOrLoad } from '@/features/store/loaders';
import type { QuizScope } from './CourseCatalogModel';

export type LoadQuizScopes = () => Promise<QuizScope[] | null>;

const ScopeColumns = z.object({
  lesson_id: z.uuid().nullable(),
  block_id: z.uuid().nullable(),
  subject_id: z.uuid().nullable(),
});

/** Tope de filas de una lectura. Si llegan tantas, la cuenta pudo quedar corta y no se enseña */
export const QUIZ_SCOPE_LIMIT = 1000;

export async function loadPublishedQuizScopes(cloud: SupabaseClient): Promise<QuizScope[] | null> {
  try {
    const { data, error } = await cloud
      .from('quizzes')
      .select('lesson_id, block_id, subject_id')
      .eq('status', 'published')
      // Un cuestionario publicado sin preguntas todavía no es una evaluación. question_count es de la misma vitrina
      .gt('question_count', 0)
      .limit(QUIZ_SCOPE_LIMIT);
    if (error) return null;
    const parsed = z.array(ScopeColumns).safeParse(data);
    if (!parsed.success || parsed.data.length >= QUIZ_SCOPE_LIMIT) return null;
    return parsed.data.map((row) => ({
      lessonId: row.lesson_id,
      blockId: row.block_id,
      subjectId: row.subject_id,
    }));
  } catch {
    return null;
  }
}

export const defaultLoadQuizScopes: LoadQuizScopes = async () => {
  try {
    const cloud = await cloudOrLoad();
    return cloud ? await loadPublishedQuizScopes(cloud) : null;
  } catch {
    return null;
  }
};
