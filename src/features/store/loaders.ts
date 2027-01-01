// Cargadores por omisión de las pantallas de la tienda. Cada pantalla los recibe por props para probarse sin
// red. Con el cliente de la nube sin bajar todavía, lo bajan. Sin servidor configurado devuelven un fallo
import type { SupabaseClient } from '@supabase/supabase-js';
import { whenSessionChecked } from '@/app/cloudState';
import { usePreferences } from '@/app/preferences';
import { getCloud, loadCloud } from '@/data/cloud/client';
import {
  loadMyAccess,
  loadMyCourseLessons,
  loadMyExpiredAccess,
  loadMyOrders,
  type MyAccessResult,
  type MyCourseLessonsResult,
  type MyExpiredAccessResult,
  type MyOrdersResult,
} from '@/data/catalog/myCourses';
import { setLessonSeen, type SetLessonSeenResult } from '@/data/catalog/lessonProgress';
import {
  loadLessonMaterials,
  downloadLessonFile,
  type DownloadResult,
  type LessonMaterialsResult,
} from '@/data/catalog/lessonMaterials';
import {
  loadMyCourseRefunds,
  requestCourseRefund,
  type MyCourseRefundsResult,
  type RequestRefundResult,
} from '@/data/catalog/courseRefunds';
import {
  loadBookingLinks,
  loadMyReview,
  loadPublicReviews,
  saveReview,
  type BookingLinksResult,
  type MyReviewResult,
  type PublicReviewsResult,
  type SaveReviewResult,
} from '@/data/catalog/reviews';
import {
  loadMyPaymentInstructions,
  type PaymentInstructionsResult,
} from '@/data/catalog/paymentInstructions';
import type { QuizGradesResult } from '@/data/catalog/quizzes';
import { loadStoreCatalog, type StoreCatalogResult } from '@/data/catalog/storeCatalog';
import { loadMyRemovedCourses } from '@/data/courses/deletion/deletionApi';
import {
  loadMyPlan,
  loadPlanOffers,
  openPlanPortal,
  startPlanCheckout,
  type MyPlanResult,
  type PlanBilling,
  type PlanCheckoutResult,
  type PlanOffersResult,
  type PlanPortalResult,
} from '@/data/commerce/coursePlans';

/** Espera a que la sesión se revise para no pedir con la llave pública en una carga en frío */
export async function cloudOrLoad(): Promise<SupabaseClient | null> {
  await whenSessionChecked();
  return getCloud() ?? (await loadCloud());
}

/**
 * El cliente de la nube solo si hay una sesión abierta. Las funciones de la cuenta (my_access, my_course_lessons,
 * my_removed_courses y las demás que leen lo del alumno) contestan 28000 sin sesión, y el navegador deja ese 401 en rojo
 * en la consola de quien solo mira la tienda. Sin sesión el cargador contesta lo mismo sin llamar. Si la sesión no se
 * puede leer, la función decide, como antes
 */
export async function cloudWithSession(): Promise<SupabaseClient | null> {
  const cloud = await cloudOrLoad();
  if (!cloud) return null;
  try {
    const { data, error } = await cloud.auth.getSession();
    if (error) return cloud;
    return data.session ? cloud : null;
  } catch {
    return cloud;
  }
}

export type LoadCatalog = () => Promise<StoreCatalogResult>;
export type LoadAccess = () => Promise<MyAccessResult>;
export type LoadCourseLessons = () => Promise<MyCourseLessonsResult>;
export type LoadOrders = () => Promise<MyOrdersResult>;
/** Lo vencido y lo quitado. Si el servidor todavía no tiene la función contesta un fallo y la sección no sale */
export type LoadExpiredAccess = () => Promise<MyExpiredAccessResult>;
export type LoadMaterials = (lessonId: string) => Promise<LessonMaterialsResult>;
export type DownloadFile = (assetId: string) => Promise<DownloadResult>;

/** Los cursos eliminados que el alumno todavía conserva. Si falla, ninguno, porque solo pinta una marca */
export type LoadRemovedCourses = () => Promise<ReadonlySet<string>>;

export const defaultLoadRemovedCourses: LoadRemovedCourses = async () => {
  const cloud = await cloudWithSession();
  return cloud ? loadMyRemovedCourses(cloud) : new Set();
};
export const defaultLoadCatalog: LoadCatalog = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? loadStoreCatalog(cloud) : { ok: false, reason: 'failed' };
};
export const defaultLoadAccess: LoadAccess = async () => {
  const cloud = await cloudWithSession();
  return cloud ? loadMyAccess(cloud) : { ok: false, reason: 'unauthorized' };
};
/**
 * La última respuesta buena de my_course_lessons, para que al perder la red la clase y el Inicio sigan a la vista. Vive
 * solo en la memoria de esta pestaña, es de una sola cuenta y se olvida al cerrar la sesión
 */
let lastCourses: {
  userId: string;
  reply: Extract<MyCourseLessonsResult, { ok: true }>;
} | null = null;
usePreferences.subscribe(({ sessionUserId }) => {
  if (lastCourses?.userId !== sessionUserId) lastCourses = null;
});

export const defaultLoadCourseLessons: LoadCourseLessons = async () => {
  const userId = usePreferences.getState().sessionUserId;
  const cloud = await cloudWithSession();
  const reply: MyCourseLessonsResult = cloud
    ? await loadMyCourseLessons(cloud)
    : { ok: false, reason: 'unauthorized' };
  // Si la cuenta cambió mientras contestaba, no se recuerda ni se presta nada
  if (userId === null || userId !== usePreferences.getState().sessionUserId) return reply;
  if (reply.ok) lastCourses = { userId, reply };
  // Solo cuando la petición falló. Sin sesión, o con la cuenta abierta en otro dispositivo, también se olvida
  else if (reply.reason !== 'failed') lastCourses = null;
  return reply.ok ? reply : (lastCourses?.reply ?? reply);
};
/** Pone o quita la marca de clase vista del alumno */
export const defaultSetLessonSeen = async (
  lessonId: string,
  seen: boolean,
): Promise<SetLessonSeenResult> => {
  const cloud = await cloudOrLoad();
  return cloud ? setLessonSeen(cloud, lessonId, seen) : { ok: false, reason: 'unauthorized' };
};
export const defaultLoadExpiredAccess: LoadExpiredAccess = async () => {
  const cloud = await cloudWithSession();
  return cloud ? loadMyExpiredAccess(cloud) : { ok: false, reason: 'unauthorized' };
};
/** Los cuestionarios de una unidad con lo que el alumno lleva en cada uno. Mis cursos lo pide una vez por unidad */
export type LoadUnitGrades = (blockId: string) => Promise<QuizGradesResult>;
export const defaultLoadUnitGrades: LoadUnitGrades = async (blockId) => {
  const cloud = await cloudWithSession();
  if (!cloud) return { ok: false, reason: 'unauthorized' };
  // Se baja aparte. Este archivo lo usan pantallas que no tienen cuestionarios
  const { loadQuizGrades } = await import('@/data/catalog/quizzes');
  return loadQuizGrades(cloud, blockId);
};
export const defaultLoadOrders: LoadOrders = async () => {
  const cloud = await cloudWithSession();
  return cloud ? loadMyOrders(cloud) : { ok: false, reason: 'unauthorized' };
};
/** El enlace a la ficha de OXXO o a los datos de SPEI de cada compra pendiente. Las compras con carrito no lo guardan */
export type LoadPaymentInstructions = () => Promise<PaymentInstructionsResult>;
export const defaultLoadPaymentInstructions: LoadPaymentInstructions = async () => {
  const cloud = await cloudWithSession();
  return cloud ? loadMyPaymentInstructions(cloud) : { ok: false, reason: 'unauthorized' };
};
export const defaultLoadMaterials: LoadMaterials = async (lessonId) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadLessonMaterials(cloud, lessonId) : { ok: false, reason: 'failed' };
};
export const defaultDownloadFile: DownloadFile = async (assetId) => {
  const cloud = await cloudOrLoad();
  return cloud ? downloadLessonFile(cloud, assetId) : { ok: false, reason: 'failed' };
};

// B2. Devoluciones de cursos del alumno
export type LoadRefunds = () => Promise<MyCourseRefundsResult>;
export type RequestRefund = (orderId: string, reason: string) => Promise<RequestRefundResult>;

export const defaultLoadRefunds: LoadRefunds = async () => {
  const cloud = await cloudWithSession();
  return cloud ? loadMyCourseRefunds(cloud) : { ok: false, reason: 'unauthorized' };
};
export const defaultRequestRefund: RequestRefund = async (orderId, reason) => {
  const cloud = await cloudOrLoad();
  return cloud
    ? requestCourseRefund(cloud, orderId, reason)
    : { ok: false, reason: 'unauthorized' };
};

// G3. Reseñas y asesorías. Solo se piden con su bandera prendida
export type LoadPublicReviews = (subjectId: string) => Promise<PublicReviewsResult>;
export type LoadMyReview = (subjectId: string) => Promise<MyReviewResult>;
export type SaveReview = (
  subjectId: string,
  rating: number,
  body: string,
) => Promise<SaveReviewResult>;
export type LoadBookingLinks = () => Promise<BookingLinksResult>;

export const defaultLoadPublicReviews: LoadPublicReviews = async (subjectId) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadPublicReviews(cloud, subjectId) : { ok: false, reason: 'failed' };
};
export const defaultLoadMyReview: LoadMyReview = async (subjectId) => {
  const cloud = await cloudWithSession();
  return cloud ? loadMyReview(cloud, subjectId) : { ok: false, reason: 'unauthorized' };
};
export const defaultSaveReview: SaveReview = async (subjectId, rating, body) => {
  const cloud = await cloudOrLoad();
  return cloud ? saveReview(cloud, subjectId, rating, body) : { ok: false, reason: 'unauthorized' };
};
export const defaultLoadBookingLinks: LoadBookingLinks = async () => {
  const cloud = await cloudWithSession();
  return cloud ? loadBookingLinks(cloud) : { ok: false, reason: 'unauthorized' };
};

// B3. Planes por suscripción. Solo se usan con la bandera coursePlans prendida
export type LoadPlanOffers = () => Promise<PlanOffersResult>;
export type LoadMyPlan = () => Promise<MyPlanResult>;
export type StartPlanCheckout = (
  productId: string,
  billing: PlanBilling,
) => Promise<PlanCheckoutResult>;
export type OpenPlanPortal = () => Promise<PlanPortalResult>;

export const defaultLoadPlanOffers: LoadPlanOffers = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? loadPlanOffers(cloud) : { ok: false };
};
export const defaultLoadMyPlan: LoadMyPlan = async () => {
  const cloud = await cloudWithSession();
  return cloud ? loadMyPlan(cloud) : { ok: false, reason: 'unauthorized' };
};
export const defaultStartPlanCheckout: StartPlanCheckout = async (productId, billing) => {
  const cloud = await cloudOrLoad();
  return cloud
    ? startPlanCheckout(cloud, productId, billing)
    : { ok: false, reason: 'unauthorized' };
};
export const defaultOpenPlanPortal: OpenPlanPortal = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? openPlanPortal(cloud) : { ok: false, reason: 'failed' };
};
