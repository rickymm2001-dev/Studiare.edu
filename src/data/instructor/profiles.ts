// Perfil público del instructor (etapa 4 del replanteo). Lee y escribe solo con las funciones de la migración
// 20270103000005_instructor_profiles.sql y de la ficha (20270110000003_instructor_file.sql), nunca la tabla. Lo público es
// solo lo que el administrador autorizó, por partes, la semblanza con sus datos y la foto. La fecha de nacimiento solo le
// llega al propio instructor aquí, y al admin en instructorFileApi.ts. La lectura pública (portada, perfil y ficha de curso)
// sirve con y sin sesión y no trae correo ni id de cuenta. Lo del instructor y lo del admin piden sesión y su rol
// por dentro. La foto vive en el bucket público instructor-photos, en una carpeta al azar que da la base. Aquí
// solo se acepta esa forma de ruta, nunca una dirección externa. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { dataUrlToBlob } from '@/data/cloud/avatars';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import { classifySessionError, type SessionFailure } from '@/data/catalog/rpcError';
import { cleanExtras, ExtrasSchema, type InstructorExtras } from './extras';

export const INSTRUCTOR_PHOTO_BUCKET = 'instructor-photos';
/** El mismo tope del bucket, en bytes */
export const INSTRUCTOR_PHOTO_MAX_BYTES = 400_000;

export const PROFILE_LIMITS = {
  slugMin: 3,
  slugMax: 60,
  name: 80,
  tagline: 140,
  bio: 2000,
  discipline: 80,
  license: 10,
  university: 120,
} as const;
export const LICENSE_PATTERN = /^[0-9]{5,10}$/;
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** Ruta de la foto en el bucket. Una carpeta al azar y un solo archivo */
export const INSTRUCTOR_PHOTO_PATH = new RegExp(`^${UUID}/photo\\.jpg$`);

const PhotoPathSchema = z.string().regex(INSTRUCTOR_PHOTO_PATH).nullable();
const SlugSchema = z.string().max(PROFILE_LIMITS.slugMax).regex(SLUG_PATTERN);

// ---------------------------------------------------------------------------------------------------
// Lectura pública
// ---------------------------------------------------------------------------------------------------

const CardRowSchema = z.object({
  slug: SlugSchema,
  display_name: z.string().min(1).max(PROFILE_LIMITS.name),
  tagline: z.string().max(PROFILE_LIMITS.tagline),
  photo_path: PhotoPathSchema,
});

export interface InstructorCard {
  slug: string;
  displayName: string;
  tagline: string;
  photoPath: string | null;
}

const toCard = (row: z.infer<typeof CardRowSchema>): InstructorCard => ({
  slug: row.slug,
  displayName: row.display_name,
  tagline: row.tagline,
  photoPath: row.photo_path,
});

export type PublicInstructorsResult =
  { ok: true; instructors: InstructorCard[] } | { ok: false; reason: 'failed' };

export async function loadPublicInstructors(
  cloud: SupabaseClient,
): Promise<PublicInstructorsResult> {
  try {
    const reply = await cloud.rpc('public_instructors');
    if (reply.error) return { ok: false, reason: 'failed' };
    const parsed = z.array(CardRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return { ok: true, instructors: parsed.data.map(toCard) };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

const PublicProfileSchema = z.object({
  slug: SlugSchema,
  display_name: z.string().min(1).max(PROFILE_LIMITS.name),
  tagline: z.string().max(PROFILE_LIMITS.tagline),
  bio: z.string().max(PROFILE_LIMITS.bio),
  photo_path: PhotoPathSchema,
  // Faltan en la versión anterior de la función
  discipline: z.string().max(PROFILE_LIMITS.discipline).nullable().optional(),
  license: z.string().regex(LICENSE_PATTERN).nullable().optional(),
  university: z.string().max(PROFILE_LIMITS.university).nullable().optional(),
  // Falta en una base sin la migración de los seis datos
  extras: ExtrasSchema,
  courses: z.array(
    z.object({
      subject_slug: z.string().min(1),
      subject_title: z.string().min(1),
      block_slug: z.string().min(1),
      block_title: z.string().min(1),
    }),
  ),
});

export interface InstructorCourse {
  subjectSlug: string;
  subjectTitle: string;
  blockSlug: string;
  blockTitle: string;
}

export interface PublicInstructor extends InstructorCard {
  bio: string;
  discipline: string | null;
  license: string | null;
  university: string | null;
  /** Formación, especialidad, experiencia, logros, motivación y disponibilidad. Solo los que llenó */
  extras: InstructorExtras;
  courses: InstructorCourse[];
}

/** instructor es null si el perfil no existe o no está publicado */
export type PublicInstructorResult =
  { ok: true; instructor: PublicInstructor | null } | { ok: false; reason: 'failed' };

export async function loadPublicInstructor(
  cloud: SupabaseClient,
  slug: string,
): Promise<PublicInstructorResult> {
  try {
    const reply = await cloud.rpc('public_instructor', { p_slug: slug });
    if (reply.error) return { ok: false, reason: 'failed' };
    if (reply.data === null || reply.data === undefined) return { ok: true, instructor: null };
    const parsed = PublicProfileSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const row = parsed.data;
    return {
      ok: true,
      instructor: {
        ...toCard(row),
        bio: row.bio,
        discipline: row.discipline ?? null,
        license: row.license ?? null,
        university: row.university ?? null,
        extras: row.extras,
        courses: row.courses.map((course) => ({
          subjectSlug: course.subject_slug,
          subjectTitle: course.subject_title,
          blockSlug: course.block_slug,
          blockTitle: course.block_title,
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** El instructor con perfil publicado de una materia, para la pestaña Instructor de la ficha. null si no hay */
export type SubjectInstructorResult =
  { ok: true; instructor: InstructorCard | null } | { ok: false; reason: 'failed' };

export async function loadSubjectInstructor(
  cloud: SupabaseClient,
  subjectId: string,
): Promise<SubjectInstructorResult> {
  try {
    const reply = await cloud.rpc('public_subject_instructor', { p_subject: subjectId });
    if (reply.error) return { ok: false, reason: 'failed' };
    const parsed = z.array(CardRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const first = parsed.data[0];
    return { ok: true, instructor: first ? toCard(first) : null };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/**
 * La dirección pública de una foto. Solo si la ruta tiene la forma <carpeta al azar>/photo.jpg. Cualquier otra cosa,
 * incluida una dirección completa, no da foto
 */
export function instructorPhotoUrl(
  cloud: Pick<SupabaseClient, 'storage'>,
  path: string | null,
): string | null {
  if (path === null || !INSTRUCTOR_PHOTO_PATH.test(path)) return null;
  try {
    const url = cloud.storage.from(INSTRUCTOR_PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
    return url.startsWith('https://') || url.startsWith('http://localhost') ? url : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------
// Lo del instructor
// ---------------------------------------------------------------------------------------------------

const ReviewStateSchema = z.enum(['review', 'approved', 'hidden']);
/** En revisión, autorizada u oculta. Lo mismo para la semblanza con sus datos y para la foto */
export type ProfileReviewState = z.infer<typeof ReviewStateSchema>;

const MyFileSchema = z.object({
  // null si todavía no arma su perfil y solo tiene algo pedido
  slug: SlugSchema.nullable(),
  display_name: z.string(),
  tagline: z.string(),
  bio: z.string(),
  photo_path: PhotoPathSchema,
  discipline: z.string().nullable(),
  license: z.string().nullable(),
  university: z.string().nullable(),
  extras: ExtrasSchema,
  birth_date: z.iso.date().nullable(),
  bio_state: ReviewStateSchema,
  photo_state: ReviewStateSchema,
  bio_requested_at: DbTimestampSchema.nullable(),
  photo_requested_at: DbTimestampSchema.nullable(),
  published: z.boolean(),
});

export interface MyInstructorProfile {
  slug: string;
  displayName: string;
  tagline: string;
  bio: string;
  photoPath: string | null;
  discipline: string | null;
  license: string | null;
  university: string | null;
  extras: InstructorExtras;
  /** AAAA-MM-DD. Nunca sale en la página pública */
  birthDate: string | null;
  bioState: ProfileReviewState;
  photoState: ProfileReviewState;
  published: boolean;
}

/** Lo que un administrador le pidió y todavía no guarda */
export interface ProfileRequests {
  bio: boolean;
  photo: boolean;
}

/** profile es null si todavía no arma su perfil. Aun así le pueden haber pedido algo */
export type MyProfileResult =
  | { ok: true; profile: MyInstructorProfile | null; requests: ProfileRequests }
  | { ok: false; reason: SessionFailure };

export async function loadMyInstructorProfile(cloud: SupabaseClient): Promise<MyProfileResult> {
  try {
    const reply = await cloud.rpc('my_instructor_file');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = MyFileSchema.nullable().safeParse(reply.data ?? null);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const row = parsed.data;
    const requests = {
      bio: typeof row?.bio_requested_at === 'string',
      photo: typeof row?.photo_requested_at === 'string',
    };
    if (row?.slug == null) return { ok: true, profile: null, requests };
    return {
      ok: true,
      requests,
      profile: {
        slug: row.slug,
        displayName: row.display_name,
        tagline: row.tagline,
        bio: row.bio,
        photoPath: row.photo_path,
        discipline: row.discipline,
        license: row.license,
        university: row.university,
        extras: row.extras,
        birthDate: row.birth_date,
        bioState: row.bio_state,
        photoState: row.photo_state,
        published: row.published,
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export const PROFILE_HINTS = [
  'invalid_slug',
  'slug_taken',
  'invalid_name',
  'invalid_tagline',
  'invalid_bio',
  'invalid_discipline',
  'invalid_license',
  'invalid_university',
  'invalid_birth_date',
  'invalid_extras',
  'no_profile',
  'photo_missing',
] as const;
export type ProfileHint = (typeof PROFILE_HINTS)[number];

export type ProfileWriteFailure = SessionFailure | ProfileHint | 'photo_too_big' | 'photo_upload';

/** Qué dijo la base de un fallo al guardar. El hint de la función distingue lo que se puede corregir */
function classifyWriteError(error: unknown): ProfileWriteFailure {
  const hint =
    typeof error === 'object' && error !== null ? (error as { hint?: unknown }).hint : null;
  const known = PROFILE_HINTS.find((value) => value === hint);
  return known ?? classifySessionError(error);
}

export interface ProfileInput {
  slug: string;
  displayName: string;
  tagline: string;
  bio: string;
  /** Los cuatro son opcionales. Vacío es sin dato */
  discipline: string;
  license: string;
  university: string;
  /** AAAA-MM-DD */
  birthDate: string;
  /** Los seis datos opcionales. Si no viene, no se tocan */
  extras?: InstructorExtras;
}

/** approved dice si lo que se guardó ya está autorizado. Si no, espera revisión y la página sigue con lo anterior */
export type SaveProfileResult =
  { ok: true; approved: boolean } | { ok: false; reason: ProfileWriteFailure };

export async function saveMyInstructorProfile(
  cloud: SupabaseClient,
  input: ProfileInput,
): Promise<SaveProfileResult> {
  try {
    const reply = await cloud.rpc('save_my_instructor_file', {
      p_slug: input.slug,
      p_display_name: input.displayName,
      p_tagline: input.tagline,
      p_bio: input.bio,
      p_discipline: input.discipline,
      p_license: input.license,
      p_university: input.university,
      p_birth_date: input.birthDate === '' ? null : input.birthDate,
    });
    if (reply.error) return { ok: false, reason: classifyWriteError(reply.error) };
    if (input.extras === undefined) return { ok: true, approved: reply.data === 'approved' };
    // Los seis datos van en su propia función. La base dice cómo quedó la semblanza después de los dos pasos
    const extras = await cloud.rpc('save_my_instructor_extras', {
      p_extras: cleanExtras(input.extras),
    });
    if (extras.error) return { ok: false, reason: classifyWriteError(extras.error) };
    return { ok: true, approved: extras.data === 'approved' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/**
 * Cambia la foto en tres pasos. La base gira la carpeta y da la ruta (begin), se sube el JPEG a esa ruta y la base
 * comprueba que está (set). La foto anterior se queda hasta ese último paso. El JPEG sale del recortador de la foto de perfil. Más de 400 KB ni se intenta
 */
export async function uploadMyInstructorPhoto(
  cloud: SupabaseClient,
  dataUrl: string,
): Promise<SaveProfileResult> {
  let blob: Blob;
  try {
    blob = dataUrlToBlob(dataUrl);
  } catch {
    return { ok: false, reason: 'photo_upload' };
  }
  if (blob.size > INSTRUCTOR_PHOTO_MAX_BYTES) return { ok: false, reason: 'photo_too_big' };
  try {
    const begun = await cloud.rpc('begin_my_instructor_photo');
    if (begun.error) return { ok: false, reason: classifyWriteError(begun.error) };
    const target = typeof begun.data === 'string' ? begun.data : '';
    if (!INSTRUCTOR_PHOTO_PATH.test(target)) return { ok: false, reason: 'failed' };
    const stored = await cloud.storage
      .from(INSTRUCTOR_PHOTO_BUCKET)
      .upload(target, blob, { contentType: 'image/jpeg', upsert: true });
    if (stored.error) return { ok: false, reason: 'photo_upload' };
    const marked = await cloud.rpc('set_my_instructor_photo', { p_present: true });
    if (marked.error) return { ok: false, reason: classifyWriteError(marked.error) };
    return { ok: true, approved: marked.data === true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Quita la foto del perfil. El archivo se queda en el bucket, la base ya no lo señala */
export async function removeMyInstructorPhoto(cloud: SupabaseClient): Promise<SaveProfileResult> {
  try {
    const reply = await cloud.rpc('set_my_instructor_photo', { p_present: false });
    if (reply.error) return { ok: false, reason: classifyWriteError(reply.error) };
    return { ok: true, approved: reply.data === true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------------
// Lo del admin
// ---------------------------------------------------------------------------------------------------

const AdminRowSchema = z.object({
  user_id: z.uuid(),
  slug: SlugSchema,
  display_name: z.string(),
  tagline: z.string(),
  bio: z.string(),
  photo_path: PhotoPathSchema,
  published: z.boolean(),
  published_at: DbTimestampSchema.nullable(),
  updated_at: DbTimestampSchema,
});

export interface AdminInstructorProfile {
  userId: string;
  slug: string;
  displayName: string;
  tagline: string;
  bio: string;
  photoPath: string | null;
  published: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

export type AdminProfilesResult =
  { ok: true; profiles: AdminInstructorProfile[] } | { ok: false; reason: SessionFailure };

export async function loadAdminInstructorProfiles(
  cloud: SupabaseClient,
): Promise<AdminProfilesResult> {
  try {
    const reply = await cloud.rpc('admin_list_instructor_profiles');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(AdminRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      profiles: parsed.data.map((row) => ({
        userId: row.user_id,
        slug: row.slug,
        displayName: row.display_name,
        tagline: row.tagline,
        bio: row.bio,
        photoPath: row.photo_path,
        published: row.published,
        publishedAt: row.published_at,
        updatedAt: row.updated_at,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** changed es false si el perfil ya estaba así */
export type PublishProfileResult =
  | { ok: true; changed: boolean }
  | { ok: false; reason: SessionFailure | 'no_profile' | 'not_instructor' };

export async function publishInstructorProfile(
  cloud: SupabaseClient,
  userId: string,
  publish: boolean,
): Promise<PublishProfileResult> {
  try {
    const reply = await cloud.rpc('admin_publish_instructor_profile', {
      p_user: userId,
      p_publish: publish,
    });
    if (reply.error) {
      const hint = (reply.error as { hint?: unknown }).hint;
      if (hint === 'no_profile' || hint === 'not_instructor') return { ok: false, reason: hint };
      return { ok: false, reason: classifySessionError(reply.error) };
    }
    return { ok: true, changed: reply.data === true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
