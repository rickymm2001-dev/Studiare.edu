// La aprobación de cursos, las clases de muestra y los precios en borrador del tablero del admin. Las pantallas lo
// reciben por parámetro (con este como valor por omisión), así sus pruebas le inyectan datos sin tocar la nube. Sin la
// nube configurada cada llamada regresa network
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CourseAdminCloud, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { loadCloud } from '@/data/cloud/client';
import * as calls from './approvalApi';
import type { ApprovalApi } from './types';

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createApprovalApi(getCloud: () => Promise<SupabaseClient | null>): ApprovalApi {
  const withCloud = async <T>(
    run: (cloud: CourseAdminCloud) => Promise<CourseAdminResult<T>>,
  ): Promise<CourseAdminResult<T>> => {
    const cloud = await getCloud();
    return cloud ? run(cloud) : { ok: false, reason: 'network' };
  };
  return {
    approve: (kind, id) => withCloud((cloud) => calls.approve(cloud, kind, id)),
    pendingCount: () => withCloud((cloud) => calls.pendingCount(cloud)),
    setCourseVisible: (subjectId, visible) =>
      withCloud((cloud) => calls.setCourseVisible(cloud, subjectId, visible)),
    setSample: (kind, id, on) => withCloud((cloud) => calls.setSample(cloud, kind, id, on)),
    readDraft: (subjectId) => withCloud((cloud) => calls.readDraft(cloud, subjectId)),
    saveDraft: (subjectId, rows) => withCloud((cloud) => calls.saveDraft(cloud, subjectId, rows)),
    clearDraft: (subjectId) => withCloud((cloud) => calls.clearDraft(cloud, subjectId)),
  };
}

export const approvalApi: ApprovalApi = createApprovalApi(loadCloud);
