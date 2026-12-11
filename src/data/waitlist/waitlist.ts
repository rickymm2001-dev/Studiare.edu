// Registro anticipado de los cursos próximos (migración 20270101000001_course_waitlist.sql). Lee y escribe solo con las
// dos funciones abiertas a anon, public_upcoming_courses y join_course_waitlist, nunca las tablas. La oferta
// (porcentaje y días) llega del servidor y no se escribe en ningún texto del cliente. La lista llega vacía con la
// bandera courseWaitlist apagada. Sin servidor o con un fallo, no hay cursos próximos y nadie ve un error. El alta
// contesta siempre lo mismo, exista ya el correo o no, y aquí tampoco se distingue. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

/** Las cinco razones que eligió Ricardo el 2026-12-11, en el orden en que se ven */
export const WAITLIST_INTERESTS = [
  'thesis',
  'publish',
  'residency_cv',
  'personal',
  'other',
] as const;
export type WaitlistInterest = (typeof WAITLIST_INTERESTS)[number];

export const WAITLIST_STAGES = [
  'basic_sciences',
  'clinical',
  'internship',
  'social_service',
  'general_physician',
  'resident',
] as const;
export type WaitlistStage = (typeof WAITLIST_STAGES)[number];

/** Especialidad de interés, opcional. La misma lista cerrada que la base, con Otra y su texto */
export const WAITLIST_SPECIALTIES = [
  'undecided',
  'internal_medicine',
  'general_surgery',
  'pediatrics',
  'gynecology_obstetrics',
  'family_medicine',
  'anesthesiology',
  'emergency_medicine',
  'radiology',
  'psychiatry',
  'orthopedics',
  'ophthalmology',
  'dermatology',
  'urology',
  'other',
] as const;
export type WaitlistSpecialty = (typeof WAITLIST_SPECIALTIES)[number];

/** Semestre opcional, del 1 al 12, como lo acepta la base */
export const WAITLIST_SEMESTER_MAX = 12;

/** Los topes de la base, para validar igual en el formulario */
export const WAITLIST_NAME_MAX = 120;
export const WAITLIST_EMAIL_MAX = 254;
export const WAITLIST_OTHER_MAX = 200;
export const WAITLIST_UNIVERSITY_MAX = 120;
export const WAITLIST_SPECIALTY_OTHER_MAX = 80;

const UpcomingRowSchema = z.object({
  slug: z.string().min(1).max(63),
  title: z.string().min(1).max(120),
  blurb: z.string().max(400),
  discount_pct: z.int().min(0).max(100),
  discount_days: z.int().min(0).max(365),
  terms: z.string().max(1000),
});

export interface UpcomingCourse {
  slug: string;
  title: string;
  blurb: string;
  /** La oferta del registro anticipado, tal como la fijó el servidor. 0 es sin descuento */
  discountPct: number;
  discountDays: number;
  /** Las condiciones del registro anticipado, en el texto que fijó el servidor. Vacío si no hay */
  terms: string;
}

export type UpcomingCoursesResult = { ok: true; courses: UpcomingCourse[] } | { ok: false };

export async function loadUpcomingCourses(cloud: SupabaseClient): Promise<UpcomingCoursesResult> {
  try {
    const reply = await cloud.rpc('public_upcoming_courses');
    if (reply.error) return { ok: false };
    const parsed = z.array(UpcomingRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false };
    return {
      ok: true,
      courses: parsed.data.map((row) => ({
        slug: row.slug,
        title: row.title,
        blurb: row.blurb,
        discountPct: row.discount_pct,
        discountDays: row.discount_days,
        terms: row.terms,
      })),
    };
  } catch {
    return { ok: false };
  }
}

export interface WaitlistInput {
  name: string;
  email: string;
  interest: WaitlistInterest;
  /** Solo se manda con el interés Otro */
  interestOther: string;
  /** null si no quiso decirlo */
  stage: WaitlistStage | null;
  /** Del 1 al 12, o null si no quiso decirlo */
  semester: number | null;
  /** Texto libre, vacío si no quiso decirlo */
  university: string;
  /** null si no quiso decirlo */
  specialty: WaitlistSpecialty | null;
  /** Solo se manda con la especialidad Otra */
  specialtyOther: string;
  consent: boolean;
  /** La versión vigente del aviso de privacidad que aceptó */
  privacyVersion: string;
  /** El código con el que llegó, si llegó con una liga de invitación */
  referralCode: string | null;
}

export type JoinWaitlistFailure = 'rate_limited' | 'unavailable' | 'invalid' | 'network' | 'failed';
export type JoinWaitlistResult = { ok: true } | { ok: false; reason: JoinWaitlistFailure };

const JoinReplySchema = z.object({ ok: z.literal(true) });

/** Qué dijo la base. 54000 son demasiados intentos, P0002 es que ya no hay registro abierto, 22023 una entrada inválida */
export function classifyJoinError(error: unknown): JoinWaitlistFailure {
  if (typeof error !== 'object' || error === null) return 'failed';
  const { code, status } = error as { code?: unknown; status?: unknown };
  if (code === '54000' || status === 429) return 'rate_limited';
  if (code === 'P0002') return 'unavailable';
  if (code === '22023') return 'invalid';
  // Sin código es que la petición ni llegó al servidor
  if (code === undefined || code === '' || code === null) return 'network';
  return 'failed';
}

export async function joinWaitlist(
  cloud: SupabaseClient,
  slug: string,
  input: WaitlistInput,
): Promise<JoinWaitlistResult> {
  try {
    const reply = await cloud.rpc('join_course_waitlist', {
      p_slug: slug,
      p_name: input.name,
      p_email: input.email,
      p_interest: input.interest,
      p_interest_other:
        input.interest === 'other' && input.interestOther.trim() !== ''
          ? input.interestOther
          : null,
      p_stage: input.stage,
      p_consent: input.consent,
      p_privacy_version: input.privacyVersion,
      p_referral_code: input.referralCode,
      p_semester: input.semester,
      p_university: input.university.trim() === '' ? null : input.university,
      p_specialty: input.specialty,
      p_specialty_other:
        input.specialty === 'other' && input.specialtyOther.trim() !== ''
          ? input.specialtyOther
          : null,
    });
    if (reply.error) return { ok: false, reason: classifyJoinError(reply.error) };
    return JoinReplySchema.safeParse(reply.data).success
      ? { ok: true }
      : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
