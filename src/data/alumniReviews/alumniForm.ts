// Validación de la encuesta de exalumnos. Funciones puras, con las mismas reglas que submit_alumni_review en la base (que
// vuelve a validar todo). Devuelve códigos y la pantalla los pone en español. El filtro de correos y teléfonos en la
// reseña es el de la encuesta de los primeros días (src/config/surveys.ts)
import { commentProblem } from '@/config/surveys';
import { WAITLIST_OTHER_MAX, type WaitlistInterest } from '@/data/waitlist/waitlist';
import { cleanName, cleanWaitlistEmail, isWaitlistEmail } from '@/data/waitlist/waitlistForm';
import {
  ALUMNI_BODY_MAX,
  ALUMNI_BODY_MIN,
  ALUMNI_NAME_MAX,
  type AlumniTeacher,
} from './alumniReviews';

export interface AlumniValues {
  name: string;
  email: string;
  teachers: readonly AlumniTeacher[];
  subjectIds: readonly string[];
  /** 0 es sin estrellas todavía */
  rating: number;
  body: string;
  /** null es que no ha contestado si le interesa Investigación */
  research: boolean | null;
  /** Si la pregunta de Investigación sale en la encuesta */
  researchAsked: boolean;
  /** Si con Sí se despliegan las preguntas del registro de Investigación. Opcional para quien no las usa */
  researchQuestions?: boolean;
  /** Para qué le interesa. Vacío es que no ha elegido */
  researchInterest?: WaitlistInterest | '';
  researchInterestOther?: string;
  consent: boolean;
}

/** Del primero al último en la pantalla, para llevar el foco al primer error */
export const ALUMNI_FIELD_ORDER = [
  'name',
  'email',
  'teachers',
  'subjects',
  'rating',
  'body',
  'research',
  'researchInterest',
  'researchInterestOther',
  'consent',
] as const;
export type AlumniField = (typeof ALUMNI_FIELD_ORDER)[number];

export type AlumniErrorCode =
  | 'name_required'
  | 'name_long'
  | 'name_contact'
  | 'email_invalid'
  | 'email_for_code'
  | 'teachers_required'
  | 'subjects_required'
  | 'rating_required'
  | 'body_short'
  | 'body_long'
  | 'body_contact'
  | 'research_required'
  | 'research_interest_required'
  | 'research_other_long'
  | 'consent_required';

export type AlumniErrors = Partial<Record<AlumniField, AlumniErrorCode>>;

export function validateAlumni(values: AlumniValues): AlumniErrors {
  const errors: AlumniErrors = {};
  const name = cleanName(values.name);
  if (name === '') errors.name = 'name_required';
  else if (name.length > ALUMNI_NAME_MAX) errors.name = 'name_long';
  else if (commentProblem(name) !== null) errors.name = 'name_contact';
  const email = cleanWaitlistEmail(values.email);
  if (email !== '' && !isWaitlistEmail(email)) errors.email = 'email_invalid';
  else if (email === '' && values.researchAsked && values.research === true) {
    errors.email = 'email_for_code';
  }
  if (values.teachers.length === 0) errors.teachers = 'teachers_required';
  if (values.subjectIds.length === 0) errors.subjects = 'subjects_required';
  if (!Number.isInteger(values.rating) || values.rating < 1 || values.rating > 5) {
    errors.rating = 'rating_required';
  }
  const body = values.body.trim();
  if (body.length < ALUMNI_BODY_MIN) errors.body = 'body_short';
  else if (body.length > ALUMNI_BODY_MAX) errors.body = 'body_long';
  else if (commentProblem(body) !== null) errors.body = 'body_contact';
  if (values.researchAsked && values.research === null) errors.research = 'research_required';
  // Las preguntas del registro de Investigación, con las reglas de join_course_waitlist. La etapa es opcional
  if (values.researchAsked && values.research === true && values.researchQuestions === true) {
    if (!values.researchInterest) errors.researchInterest = 'research_interest_required';
    else if (
      values.researchInterest === 'other' &&
      (values.researchInterestOther ?? '').trim().length > WAITLIST_OTHER_MAX
    ) {
      errors.researchInterestOther = 'research_other_long';
    }
  }
  if (!values.consent) errors.consent = 'consent_required';
  return errors;
}

export function firstAlumniError(errors: AlumniErrors): AlumniField | null {
  return ALUMNI_FIELD_ORDER.find((field) => errors[field] !== undefined) ?? null;
}
