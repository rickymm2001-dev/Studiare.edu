// La ficha del instructor en Personas (migración 20270110000003_instructor_file.sql). Cada llamada es una función de la
// base que pide sesión, rol admin o dueño, dispositivo activo y que la cuenta sea de un instructor. La foto va al bucket
// público instructor-photos, a la ruta al azar que da la base, con la sesión del admin. La fecha de nacimiento solo
// llega aquí y al propio instructor. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { dataUrlToBlob } from '@/data/cloud/avatars';
import { cleanExtras, ExtrasSchema } from '@/data/instructor/extras';
import {
  INSTRUCTOR_PHOTO_BUCKET,
  INSTRUCTOR_PHOTO_MAX_BYTES,
  INSTRUCTOR_PHOTO_PATH,
  instructorPhotoUrl,
} from '@/data/instructor/profiles';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import type { InstructorFile, InstructorFileApi } from './instructorFileTypes';
import type { PeopleResult } from './peopleApi';
import { callPeople, withPeopleCloud } from './peopleRpc';

const StateSchema = z.enum(['review', 'approved', 'hidden']);

const FileSchema = z.object({
  user_id: z.uuid(),
  slug: z.string().nullable(),
  display_name: z.string(),
  tagline: z.string(),
  bio: z.string(),
  photo_path: z.string().regex(INSTRUCTOR_PHOTO_PATH).nullable(),
  discipline: z.string().nullable(),
  license: z.string().nullable(),
  university: z.string().nullable(),
  extras: ExtrasSchema,
  birth_date: z.iso.date().nullable(),
  courses: z.array(z.string()),
  member_since: DbTimestampSchema,
  bio_state: StateSchema,
  photo_state: StateSchema,
  bio_requested_at: DbTimestampSchema.nullable(),
  photo_requested_at: DbTimestampSchema.nullable(),
  published: z.boolean(),
});

function readFile(cloud: SupabaseClient, data: unknown): InstructorFile | null | undefined {
  if (data === null || data === undefined) return null;
  const parsed = FileSchema.safeParse(data);
  if (!parsed.success) return undefined;
  const row = parsed.data;
  return {
    userId: row.user_id,
    slug: row.slug,
    displayName: row.display_name,
    tagline: row.tagline,
    bio: row.bio,
    photoUrl: instructorPhotoUrl(cloud, row.photo_path),
    discipline: row.discipline,
    license: row.license,
    university: row.university,
    extras: row.extras,
    birthDate: row.birth_date,
    courses: row.courses,
    memberSince: row.member_since,
    bioState: row.bio_state,
    photoState: row.photo_state,
    bioRequestedAt: row.bio_requested_at,
    photoRequestedAt: row.photo_requested_at,
    published: row.published,
  };
}

const done = () => true as const;

const badPhoto = (message: string): PeopleResult<never> => ({
  ok: false,
  reason: 'invalid',
  message,
});

/** Los mismos tres pasos que la del instructor. La base da la ruta, se sube el JPEG y la base comprueba que está */
async function savePhoto(
  cloud: SupabaseClient,
  userId: string,
  dataUrl: string,
): Promise<PeopleResult<true>> {
  let blob: Blob;
  try {
    blob = dataUrlToBlob(dataUrl);
  } catch {
    return badPhoto('No pudimos abrir esa imagen. Prueba con otra');
  }
  if (blob.size > INSTRUCTOR_PHOTO_MAX_BYTES) {
    return badPhoto('La foto pesa demasiado. Elige una más ligera');
  }
  const begun = await callPeople(
    cloud,
    'admin_begin_instructor_photo',
    { p_user: userId },
    (data) => (typeof data === 'string' && INSTRUCTOR_PHOTO_PATH.test(data) ? data : undefined),
  );
  if (!begun.ok) return begun;
  try {
    const stored = await cloud.storage
      .from(INSTRUCTOR_PHOTO_BUCKET)
      .upload(begun.value, blob, { contentType: 'image/jpeg', upsert: true });
    if (stored.error) return badPhoto('No pudimos subir la foto. Inténtalo de nuevo');
  } catch {
    return { ok: false, reason: 'network' };
  }
  return callPeople(cloud, 'admin_set_instructor_photo', { p_user: userId, p_present: true }, done);
}

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createInstructorFileApi(
  getCloud: () => Promise<SupabaseClient | null>,
): InstructorFileApi {
  return {
    read: (userId) =>
      withPeopleCloud(getCloud, (cloud) =>
        callPeople(cloud, 'admin_instructor_file', { p_user: userId }, (data) =>
          readFile(cloud, data),
        ),
      ),
    save: (userId, input) =>
      withPeopleCloud(getCloud, async (cloud) => {
        const saved = await callPeople(
          cloud,
          'admin_save_instructor_file',
          {
            p_user: userId,
            p_display_name: input.displayName,
            p_tagline: input.tagline,
            p_bio: input.bio,
            p_discipline: input.discipline,
            p_license: input.license,
            p_university: input.university,
            p_birth_date: input.birthDate === '' ? null : input.birthDate,
          },
          done,
        );
        if (!saved.ok || input.extras === undefined) return saved;
        // Los seis datos van en su propia función y también quedan autorizados
        return callPeople(
          cloud,
          'admin_save_instructor_extras',
          { p_user: userId, p_extras: cleanExtras(input.extras) },
          done,
        );
      }),
    savePhoto: (userId, dataUrl) =>
      withPeopleCloud(getCloud, (cloud) => savePhoto(cloud, userId, dataUrl)),
    review: (userId, part, state) =>
      withPeopleCloud(getCloud, (cloud) =>
        callPeople(
          cloud,
          'admin_review_instructor_part',
          { p_user: userId, p_part: part, p_state: state },
          done,
        ),
      ),
    request: (userId, part) =>
      withPeopleCloud(getCloud, (cloud) =>
        callPeople(cloud, 'admin_request_instructor_part', { p_user: userId, p_part: part }, done),
      ),
    publish: (userId, published) =>
      withPeopleCloud(getCloud, (cloud) =>
        callPeople(
          cloud,
          'admin_publish_instructor_profile',
          { p_user: userId, p_publish: published },
          done,
        ),
      ),
  };
}
