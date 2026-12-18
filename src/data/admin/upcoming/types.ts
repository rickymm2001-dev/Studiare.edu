// Contrato de las encuestas sobre próximos cursos del admin
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';

export interface UpcomingSurvey {
  id: string;
  slug: string;
  title: string;
  blurb: string;
  terms: string;
  /** Si sale en la página */
  active: boolean;
  couponCode: string | null;
  discountPct: number;
  /** Cuántos días vale el descuento desde que abre el curso */
  discountDays: number;
  /** A cuántas personas se les manda el código. null es sin tope */
  codeLimit: number | null;
  registered: number;
  /** Conteos por la clave de interés y de etapa de waitlistForm. La etapa vacía va en none */
  interests: Record<string, number>;
  stages: Record<string, number>;
}

export interface UpcomingSurveyInput {
  title: string;
  blurb: string;
  terms: string;
  couponCode: string;
  discountPct: number;
  discountDays: number;
  codeLimit: number | null;
}

/** Lo que el admin ve antes de avisar que un curso ya abrió. Solo conteos, sin nombres ni correos */
export interface UpcomingOpenPreview {
  /** Registros del curso próximo */
  total: number;
  /** A cuántos ya se les avisó */
  already: number;
  /** A cuántos les llegaría el correo ahora */
  pending: number;
  /** Cuántos de esos correos llevan el código de descuento */
  withCode: number;
  /** Cuántos quedan fuera porque se negaron a recibir avisos */
  optedOut: number;
  couponCode: string | null;
  /** Si el cupón de ese código existe, está activo y vigente */
  couponReady: boolean;
  /** off es el envío de correos apagado. paused es este tipo en pausa, y entonces los correos esperan en la cola */
  delivery: 'off' | 'paused' | 'on';
  /** El curso publicado con el mismo slug, si lo hay */
  suggested: string | null;
  /** Los cursos publicados, para elegir el que abrió */
  subjects: { slug: string; title: string }[];
}

export type UpcomingOpenRefusal = 'subject_not_published' | 'delivery_off' | 'coupon_missing';

export type UpcomingOpenNotice =
  { sent: true; queued: number; withCode: number } | { sent: false; reason: UpcomingOpenRefusal };

export interface UpcomingAdminApi {
  /** Sin las eliminadas */
  list(): Promise<CourseAdminResult<UpcomingSurvey[]>>;
  create(input: UpcomingSurveyInput): Promise<CourseAdminResult<string>>;
  update(id: string, input: UpcomingSurveyInput): Promise<CourseAdminResult<true>>;
  setActive(id: string, active: boolean): Promise<CourseAdminResult<true>>;
  /** La quita de la página y del panel. Conserva su lista de registros */
  remove(id: string): Promise<CourseAdminResult<true>>;
  /** A cuántas personas les llegaría el aviso de que el curso ya abrió. No manda nada */
  openPreview(id: string): Promise<CourseAdminResult<UpcomingOpenPreview>>;
  /** Encola el aviso de apertura a quienes no lo han recibido. subjectSlug es el curso publicado al que lleva el correo */
  notifyOpen(id: string, subjectSlug: string): Promise<CourseAdminResult<UpcomingOpenNotice>>;
}
