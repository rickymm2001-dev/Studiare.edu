// Reseñas y asesorías (G3). Lee y escribe solo con las funciones de la migración 20261227000001_reviews_booking.sql,
// nunca las tablas. La lectura pública (public_reviews) sirve con y sin sesión y no trae correos. my_review,
// save_review y my_booking_links piden sesión y dispositivo activo. La dirección de la página de citas solo llega
// si la base comprueba acceso vigente a una materia de ese instructor, y aquí se vuelve a exigir que sea https antes
// de ponerla en un enlace. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import { classifySessionError, type SessionFailure } from './rpcError';

/** Largo máximo del comentario, el mismo tope de la base */
export const REVIEW_BODY_MAX = 600;

const PublicReviewRowSchema = z.object({
  rating: z.int().min(1).max(5),
  body: z.string().max(REVIEW_BODY_MAX),
  created_at: DbTimestampSchema,
  updated_at: DbTimestampSchema,
  display_name: z.string().min(1).max(40),
  average_rating: z.coerce.number().min(1).max(5),
  review_count: z.coerce.number().int().min(1),
});

export interface PublicReview {
  rating: number;
  body: string;
  updatedAt: string;
  displayName: string;
}

export interface SubjectReviews {
  /** Promedio de todas las reseñas visibles de la materia, con dos decimales */
  average: number;
  /** Cuántas reseñas visibles tiene la materia, aunque aquí lleguen menos */
  count: number;
  reviews: PublicReview[];
}

/** reviews es null si la materia no tiene ninguna. Entonces la ficha no pinta la sección */
export type PublicReviewsResult =
  { ok: true; reviews: SubjectReviews | null } | { ok: false; reason: 'failed' };

export async function loadPublicReviews(
  cloud: SupabaseClient,
  subjectId: string,
): Promise<PublicReviewsResult> {
  try {
    const reply = await cloud.rpc('public_reviews', {
      p_subject: subjectId,
      p_limit: 20,
      p_offset: 0,
    });
    if (reply.error) return { ok: false, reason: 'failed' };
    const parsed = z.array(PublicReviewRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const first = parsed.data[0];
    if (!first) return { ok: true, reviews: null };
    return {
      ok: true,
      reviews: {
        average: first.average_rating,
        count: first.review_count,
        reviews: parsed.data.map((row) => ({
          rating: row.rating,
          body: row.body,
          updatedAt: row.updated_at,
          displayName: row.display_name,
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

const MyReviewRowSchema = z.object({
  can_review: z.boolean(),
  rating: z.int().min(1).max(5).nullable(),
  body: z.string().nullable(),
});

export interface MyReview {
  /** Si tiene acceso vigente a la materia y por eso puede dejar o editar su reseña */
  canReview: boolean;
  rating: number | null;
  body: string;
}

export type MyReviewResult = { ok: true; review: MyReview } | { ok: false; reason: SessionFailure };

export async function loadMyReview(
  cloud: SupabaseClient,
  subjectId: string,
): Promise<MyReviewResult> {
  try {
    const reply = await cloud.rpc('my_review', { p_subject: subjectId });
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(MyReviewRowSchema).safeParse(reply.data ?? []);
    const row = parsed.success ? parsed.data[0] : undefined;
    if (!row) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      review: { canReview: row.can_review, rating: row.rating, body: row.body ?? '' },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type SaveReviewFailure = SessionFailure | 'no_access' | 'invalid_rating' | 'invalid_text';
export type SaveReviewResult = { ok: true } | { ok: false; reason: SaveReviewFailure };

/** Qué dijo la base de un fallo al guardar. El hint de la función distingue lo que se puede corregir */
function classifySaveError(error: unknown): SaveReviewFailure {
  const hint =
    typeof error === 'object' && error !== null ? (error as { hint?: unknown }).hint : null;
  if (hint === 'no_access' || hint === 'invalid_rating' || hint === 'invalid_text') return hint;
  return classifySessionError(error);
}

export async function saveReview(
  cloud: SupabaseClient,
  subjectId: string,
  rating: number,
  body: string,
): Promise<SaveReviewResult> {
  try {
    const reply = await cloud.rpc('save_review', {
      p_subject: subjectId,
      p_rating: rating,
      p_body: body,
    });
    if (reply.error) return { ok: false, reason: classifySaveError(reply.error) };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------------
// Asesorías
// ---------------------------------------------------------------------------------------------------

/** Solo https, sin espacios. La base ya lo exige, y aquí se vuelve a revisar antes de poner el enlace */
function isHttpsUrl(value: string): boolean {
  if (/\s/.test(value)) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

const BookingUrlSchema = z.string().max(300).refine(isHttpsUrl);

const BookingLinkRowSchema = z.object({
  subject_id: z.uuid(),
  subject_title: z.string(),
  instructor_name: z.string(),
  booking_url: BookingUrlSchema,
});

export interface BookingLink {
  subjectId: string;
  subjectTitle: string;
  instructorName: string;
  url: string;
}

export type BookingLinksResult =
  { ok: true; links: BookingLink[] } | { ok: false; reason: SessionFailure };

export async function loadBookingLinks(cloud: SupabaseClient): Promise<BookingLinksResult> {
  try {
    const reply = await cloud.rpc('my_booking_links');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    if (!Array.isArray(reply.data ?? [])) return { ok: false, reason: 'failed' };
    // Fila por fila. Una dirección rara descarta solo su botón, no los de las demás materias
    const links: BookingLink[] = [];
    for (const raw of (reply.data ?? []) as unknown[]) {
      const row = BookingLinkRowSchema.safeParse(raw);
      if (!row.success) continue;
      links.push({
        subjectId: row.data.subject_id,
        subjectTitle: row.data.subject_title,
        instructorName: row.data.instructor_name,
        url: row.data.booking_url,
      });
    }
    return { ok: true, links };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
