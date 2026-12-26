// El panel de instructor habla con la base por este objeto. Las pantallas lo reciben por parámetro (con este como
// valor por omisión), así sus pruebas le inyectan datos sin tocar la nube. Sin la nube configurada cada llamada
// regresa network
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadCloud } from '@/data/cloud/client';
import * as calls from './instructorApi';
import type { InstructorCloud, InstructorResult } from './instructorApi';

type Tail<F> = F extends (cloud: InstructorCloud, ...rest: infer R) => infer O
  ? (...rest: R) => O
  : never;

const KEYS = [
  'listSubjects',
  'getSubject',
  'createSubject',
  'updateSubject',
  'createBlock',
  'updateBlock',
  'createLesson',
  'updateLesson',
  'getLesson',
  'setStatus',
  'withdrawFromApproval',
  'deleteItem',
  'lessonDeleteCheck',
  'reorder',
  'moveLesson',
  'listQuizzes',
  'getQuiz',
  'createQuiz',
  'updateQuiz',
  'setQuizStatus',
  'deleteQuiz',
  'saveQuestion',
  'deleteQuestion',
  'reorderQuestions',
  'listStudents',
  'listAllStudents',
  'listStudentDates',
  'listSales',
  'salesByMonth',
  'earningsByMonth',
  'royaltyNow',
  'myPayouts',
  'listQuizResults',
  'getQuizResult',
  'getBookingUrl',
  'setBookingUrl',
  'uploadLessonFile',
  'removeLessonFile',
  'sweepLessonFiles',
  'uploadLessonVideo',
  'lessonVideoStatus',
  'lessonVideoLimits',
] as const satisfies readonly (keyof typeof calls)[];

type ApiKey = (typeof KEYS)[number];
export type InstructorApi = { [K in ApiKey]: Tail<(typeof calls)[K]> };

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createInstructorApi(getCloud: () => Promise<SupabaseClient | null>): InstructorApi {
  const api: Record<string, unknown> = {};
  for (const key of KEYS) {
    api[key] = async (...args: unknown[]) => {
      const cloud = await getCloud();
      const fn = calls[key] as (cloud: InstructorCloud, ...rest: unknown[]) => Promise<unknown>;
      if (!cloud) {
        // Las subidas tienen su propia forma de falla. El resto usa la de las funciones de la base
        if (key === 'uploadLessonFile' || key === 'removeLessonFile' || key === 'sweepLessonFiles')
          return { ok: false, reason: 'failed' };
        if (key === 'lessonVideoStatus') return { ok: false, reason: 'failed' };
        if (key === 'lessonVideoLimits') return null;
        if (key === 'uploadLessonVideo') return { ok: false, reason: 'failed', incomplete: false };
        const none: InstructorResult<never> = { ok: false, reason: 'network' };
        return none;
      }
      return fn(cloud, ...args);
    };
  }
  return api as unknown as InstructorApi;
}

export const instructorApi: InstructorApi = createInstructorApi(loadCloud);
