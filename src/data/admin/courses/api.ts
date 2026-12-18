// El panel de cursos habla con la base por este objeto. Las pantallas lo reciben por parámetro (con este como
// valor por omisión), así sus pruebas le inyectan datos sin tocar la nube. Sin la nube configurada cada llamada
// regresa network
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadCloud } from '@/data/cloud/client';
import * as calls from './courseAdminApi';
import type { CourseAdminCloud, CourseAdminResult } from './courseAdminApi';

type Tail<F> = F extends (cloud: CourseAdminCloud, ...rest: infer R) => infer O
  ? (...rest: R) => O
  : never;

type Calls = typeof calls;
type ApiKey =
  | 'findStudent'
  | 'listUserAccess'
  | 'giveAccess'
  | 'notifyAccess'
  | 'revokeAccess'
  | 'listOrders'
  | 'listIncidents'
  | 'listProducts'
  | 'listPriceHistory'
  | 'createProduct'
  | 'updateProduct'
  | 'setProductPrice'
  | 'listInstructors'
  | 'listSubjects'
  | 'setInstructorRole'
  | 'assignSubjectInstructor'
  | 'listAlerts'
  | 'attendAlert'
  | 'listReviews'
  | 'setReviewHidden'
  | 'listBlocks'
  | 'listLessons';

export type CourseAdminApi = { [K in ApiKey]: Tail<Calls[K]> };

const KEYS: readonly ApiKey[] = [
  'findStudent',
  'listUserAccess',
  'giveAccess',
  'notifyAccess',
  'revokeAccess',
  'listOrders',
  'listIncidents',
  'listProducts',
  'listPriceHistory',
  'createProduct',
  'updateProduct',
  'setProductPrice',
  'listInstructors',
  'listSubjects',
  'setInstructorRole',
  'assignSubjectInstructor',
  'listAlerts',
  'attendAlert',
  'listReviews',
  'setReviewHidden',
  'listBlocks',
  'listLessons',
];

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createCourseAdminApi(
  getCloud: () => Promise<SupabaseClient | null>,
): CourseAdminApi {
  const api: Record<string, unknown> = {};
  for (const key of KEYS) {
    api[key] = async (...args: unknown[]): Promise<CourseAdminResult<never>> => {
      const cloud = await getCloud();
      if (!cloud) return { ok: false, reason: 'network' };
      const fn = calls[key] as (cloud: CourseAdminCloud, ...rest: unknown[]) => Promise<never>;
      return fn(cloud, ...args);
    };
  }
  return api as unknown as CourseAdminApi;
}

export const courseAdminApi: CourseAdminApi = createCourseAdminApi(loadCloud);
