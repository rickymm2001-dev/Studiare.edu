// El corte de comisiones habla con la base por este objeto. La pantalla lo recibe por parámetro (con este como
// valor por omisión), así su prueba le inyecta datos sin tocar la nube. Sin la nube configurada cada llamada
// regresa network
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadCloud } from '@/data/cloud/client';
import type { CourseAdminCloud, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import * as calls from './commissionsApi';

type Tail<F> = F extends (cloud: CourseAdminCloud, ...rest: infer R) => infer O
  ? (...rest: R) => O
  : never;

type Calls = typeof calls;
type ApiKey =
  | 'listBalances'
  | 'listCuts'
  | 'listCutLines'
  | 'listSkipped'
  | 'listCreditBalances'
  | 'listLedger'
  | 'draftCut'
  | 'closeCut'
  | 'recordPayout'
  | 'abandonCut'
  | 'retryCommission'
  | 'payBalance'
  | 'refreshCuts';

export type CommissionsApi = { [K in ApiKey]: Tail<Calls[K]> };

const KEYS: readonly ApiKey[] = [
  'listBalances',
  'listCuts',
  'listCutLines',
  'listSkipped',
  'listCreditBalances',
  'listLedger',
  'draftCut',
  'closeCut',
  'recordPayout',
  'abandonCut',
  'retryCommission',
  'payBalance',
  'refreshCuts',
];

export function createCommissionsApi(
  getCloud: () => Promise<SupabaseClient | null>,
): CommissionsApi {
  const api: Record<string, unknown> = {};
  for (const key of KEYS) {
    api[key] = async (...args: unknown[]): Promise<CourseAdminResult<never>> => {
      const cloud = await getCloud();
      if (!cloud) return { ok: false, reason: 'network' };
      const fn = calls[key] as (cloud: CourseAdminCloud, ...rest: unknown[]) => Promise<never>;
      return fn(cloud, ...args);
    };
  }
  return api as unknown as CommissionsApi;
}

export const commissionsApi: CommissionsApi = createCommissionsApi(loadCloud);
