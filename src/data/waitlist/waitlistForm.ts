// Validación del formulario de registro anticipado. Funciones puras, sin React, con las mismas reglas que
// join_course_waitlist en la base (que vuelve a validar todo). Devuelve códigos y la pantalla los pone en español
import {
  WAITLIST_EMAIL_MAX,
  WAITLIST_NAME_MAX,
  WAITLIST_OTHER_MAX,
  WAITLIST_INTERESTS,
  WAITLIST_SPECIALTY_OTHER_MAX,
  WAITLIST_UNIVERSITY_MAX,
  type WaitlistInterest,
  type WaitlistSpecialty,
} from './waitlist';

export type WaitlistField =
  | 'name'
  | 'email'
  | 'interest'
  | 'interestOther'
  | 'university'
  | 'specialtyOther'
  | 'consent';

export type WaitlistErrorCode =
  | 'name_required'
  | 'name_long'
  | 'email_required'
  | 'email_invalid'
  | 'interest_required'
  | 'other_long'
  | 'university_long'
  | 'specialty_other_long'
  | 'consent_required';

export interface WaitlistValues {
  name: string;
  email: string;
  interest: WaitlistInterest | '';
  interestOther: string;
  /** Opcionales. Vacío es que no lo quiso decir */
  university?: string;
  specialty?: WaitlistSpecialty | '';
  specialtyOther?: string;
  consent: boolean;
}

export type WaitlistErrors = Partial<Record<WaitlistField, WaitlistErrorCode>>;

/** Del primero al último en la pantalla, para llevar el foco al primer error */
export const WAITLIST_FIELD_ORDER: readonly WaitlistField[] = [
  'name',
  'email',
  'interest',
  'interestOther',
  'university',
  'specialtyOther',
  'consent',
];

/** Nombre sin espacios de más, como lo guarda la base */
export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/** Correo sin espacios y en minúsculas, como lo guarda la base */
export function cleanWaitlistEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

const EMAIL_SHAPE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

export function isWaitlistEmail(raw: string): boolean {
  const email = cleanWaitlistEmail(raw);
  return email.length <= WAITLIST_EMAIL_MAX && EMAIL_SHAPE.test(email);
}

export function validateWaitlist(values: WaitlistValues): WaitlistErrors {
  const errors: WaitlistErrors = {};
  const name = cleanName(values.name);
  if (name === '') errors.name = 'name_required';
  else if (name.length > WAITLIST_NAME_MAX) errors.name = 'name_long';
  if (cleanWaitlistEmail(values.email) === '') errors.email = 'email_required';
  else if (!isWaitlistEmail(values.email)) errors.email = 'email_invalid';
  if (values.interest === '' || !WAITLIST_INTERESTS.includes(values.interest)) {
    errors.interest = 'interest_required';
  }
  if (values.interest === 'other' && values.interestOther.trim().length > WAITLIST_OTHER_MAX) {
    errors.interestOther = 'other_long';
  }
  if (cleanName(values.university ?? '').length > WAITLIST_UNIVERSITY_MAX) {
    errors.university = 'university_long';
  }
  if (
    values.specialty === 'other' &&
    (values.specialtyOther ?? '').trim().length > WAITLIST_SPECIALTY_OTHER_MAX
  ) {
    errors.specialtyOther = 'specialty_other_long';
  }
  if (!values.consent) errors.consent = 'consent_required';
  return errors;
}

/** El primer campo con error en el orden de la pantalla, o null */
export function firstInvalidField(errors: WaitlistErrors): WaitlistField | null {
  return WAITLIST_FIELD_ORDER.find((field) => errors[field] !== undefined) ?? null;
}
