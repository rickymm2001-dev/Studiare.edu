// Por dónde hablan las pantallas de las reseñas de exalumnos. Con la nube, por las funciones de la base. Sin la nube y
// fuera de producción, por el prototipo que guarda en este navegador. El cliente de la nube y el prototipo se bajan con
// import dinámico, para no pesar en las pantallas públicas
import { readAppEnv } from '@/config/featureFlags';
import { cloudConfigured, readCloudConfig } from '@/data/cloud/client';
import {
  listAlumniReviews,
  loadAlumniOptions,
  loadAlumniReviews,
  removeAlumniReview,
  setAlumniStatus,
  submitAlumniReview,
  type AlumniReviewsApi,
} from './alumniReviews';

/** Si lo que se ve es el prototipo. En producción nunca, aunque falte la configuración de la nube */
export function isAlumniDemo(env: Record<string, unknown> = import.meta.env): boolean {
  return readAppEnv(env) !== 'production' && readCloudConfig(env) === null;
}

async function cloudWhenChecked() {
  const { whenSessionChecked } = await import('@/app/cloudState');
  await whenSessionChecked();
  const { getCloud, loadCloud } = await import('@/data/cloud/client');
  return getCloud() ?? (await loadCloud());
}

const demo = async () => (await import('./demoStore')).alumniDemoApi;
const offline = { ok: false, reason: 'network' } as const;

export const alumniReviewsApi: AlumniReviewsApi = {
  options: async () => {
    if (isAlumniDemo()) return (await demo()).options();
    const cloud = await cloudWhenChecked();
    if (cloud) return loadAlumniOptions(cloud);
    // Con la nube configurada, no tener cliente es que no se pudo bajar
    if (cloudConfigured()) throw new Error('alumni_survey_options');
    return null;
  },
  submit: async (input) => {
    if (isAlumniDemo()) return (await demo()).submit(input);
    const cloud = await cloudWhenChecked();
    return cloud ? submitAlumniReview(cloud, input) : offline;
  },
  forSubject: async (subjectId) => {
    if (isAlumniDemo()) return (await demo()).forSubject(subjectId);
    const cloud = await cloudWhenChecked();
    return cloud ? loadAlumniReviews(cloud, subjectId) : null;
  },
  adminList: async (status, page) => {
    if (isAlumniDemo()) return (await demo()).adminList(status, page);
    const cloud = await cloudWhenChecked();
    return cloud ? listAlumniReviews(cloud, status, page) : offline;
  },
  setStatus: async (id, status) => {
    if (isAlumniDemo()) return (await demo()).setStatus(id, status);
    const cloud = await cloudWhenChecked();
    return cloud ? setAlumniStatus(cloud, id, status) : offline;
  },
  remove: async (id) => {
    if (isAlumniDemo()) return (await demo()).remove(id);
    const cloud = await cloudWhenChecked();
    return cloud ? removeAlumniReview(cloud, id) : offline;
  },
};
