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

export interface UpcomingAdminApi {
  /** Sin las eliminadas */
  list(): Promise<CourseAdminResult<UpcomingSurvey[]>>;
  create(input: UpcomingSurveyInput): Promise<CourseAdminResult<string>>;
  update(id: string, input: UpcomingSurveyInput): Promise<CourseAdminResult<true>>;
  setActive(id: string, active: boolean): Promise<CourseAdminResult<true>>;
  /** La quita de la página y del panel. Conserva su lista de registros */
  remove(id: string): Promise<CourseAdminResult<true>>;
}
