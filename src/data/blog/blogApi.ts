// Blog (docs/BLOG.md). Lee y escribe solo con las funciones de la migración 20270105000001_blog.sql, nunca la tabla. La
// lectura pública (lista y entrada) sirve con y sin sesión y solo trae entradas publicadas, sin id ni correo. Lo del admin
// pide sesión y rol por dentro. Las respuestas se validan con zod. Si el servidor todavía no tiene las funciones, por
// ejemplo porque la migración no se aplica, el resultado es unavailable y la pantalla lo dice con calma. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import { BLOG_SLUG_MAX, BLOG_SLUG_PATTERN } from '@/engines/blogSlug';

export type BlogCloud = Pick<SupabaseClient, 'rpc'>;

export const BLOG_LIMITS = {
  title: 140,
  titleMin: 3,
  slug: 80,
  summary: 300,
  body: 60_000,
  author: 80,
  authorMin: 2,
} as const;

/** Entradas por página de la lista pública */
export const BLOG_PAGE_SIZE = 10;

const SlugSchema = z.string().max(BLOG_SLUG_MAX).regex(BLOG_SLUG_PATTERN);

// ---------------------------------------------------------------------------------------------------
// Lectura pública
// ---------------------------------------------------------------------------------------------------

const CardRowSchema = z.object({
  slug: SlugSchema,
  title: z.string().min(1).max(BLOG_LIMITS.title),
  summary: z.string().max(BLOG_LIMITS.summary),
  author_name: z.string().min(1).max(BLOG_LIMITS.author),
  published_at: DbTimestampSchema,
});

const PostRowSchema = CardRowSchema.extend({
  body_md: z.string().max(BLOG_LIMITS.body),
  updated_at: DbTimestampSchema,
});

export interface BlogPostCard {
  slug: string;
  title: string;
  summary: string;
  authorName: string;
  publishedAt: string;
}

export interface BlogPost extends BlogPostCard {
  bodyMd: string;
  updatedAt: string;
}

/** failed es un fallo de red o de respuesta. unavailable es que el servidor no tiene las funciones del blog */
export type BlogReadFailure = 'failed' | 'unavailable';

interface RpcErrorLike {
  code?: string | undefined;
  status?: number | undefined;
  message?: string | undefined;
}

/** PostgREST contesta PGRST202 (o un 404) cuando la función no existe en la base */
export function isMissingFunction(error: RpcErrorLike): boolean {
  return error.code === 'PGRST202' || error.code === '42883' || error.status === 404;
}

const toCard = (row: z.infer<typeof CardRowSchema>): BlogPostCard => ({
  slug: row.slug,
  title: row.title,
  summary: row.summary,
  authorName: row.author_name,
  publishedAt: row.published_at,
});

export type BlogPostsResult =
  { ok: true; posts: BlogPostCard[] } | { ok: false; reason: BlogReadFailure };

/** Una página de entradas, de la más nueva a la más vieja. before es la fecha de la última que ya se vio */
export async function loadBlogPosts(
  cloud: BlogCloud,
  options: { limit?: number; before?: string | null } = {},
): Promise<BlogPostsResult> {
  try {
    const reply = await cloud.rpc('public_blog_posts', {
      p_limit: options.limit ?? BLOG_PAGE_SIZE,
      p_before: options.before ?? null,
    });
    if (reply.error) {
      return { ok: false, reason: isMissingFunction(reply.error) ? 'unavailable' : 'failed' };
    }
    const parsed = z.array(CardRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return { ok: true, posts: parsed.data.map(toCard) };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** post es null si la entrada no existe o no está publicada */
export type BlogPostResult =
  { ok: true; post: BlogPost | null } | { ok: false; reason: BlogReadFailure };

export async function loadBlogPost(cloud: BlogCloud, slug: string): Promise<BlogPostResult> {
  try {
    const reply = await cloud.rpc('public_blog_post', { p_slug: slug });
    if (reply.error) {
      return { ok: false, reason: isMissingFunction(reply.error) ? 'unavailable' : 'failed' };
    }
    const rows = Array.isArray(reply.data) ? (reply.data as unknown[]) : [];
    if (rows.length === 0) return { ok: true, post: null };
    const parsed = PostRowSchema.safeParse(rows[0]);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      post: {
        ...toCard(parsed.data),
        bodyMd: parsed.data.body_md,
        updatedAt: parsed.data.updated_at,
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------------
// Lo del admin
// ---------------------------------------------------------------------------------------------------

/** Los hints con los que la base explica qué corregir */
export const BLOG_HINTS = [
  'invalid_slug',
  'invalid_title',
  'invalid_summary',
  'invalid_body',
  'invalid_author',
  'invalid_status',
  'slug_taken',
  'not_found',
  'incomplete',
] as const;
export type BlogHint = (typeof BLOG_HINTS)[number];

export type BlogAdminFailure =
  'not_admin' | 'no_session' | 'network' | 'invalid' | 'unavailable' | 'unknown';
export type BlogAdminResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: BlogAdminFailure; hint?: BlogHint; message?: string };

function adminFailure(error: RpcErrorLike & { hint?: string | undefined }): BlogAdminResult<never> {
  if (isMissingFunction(error)) return { ok: false, reason: 'unavailable' };
  if (error.code === '42501') return { ok: false, reason: 'not_admin' };
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  if (error.code === '22023') {
    const hint = (BLOG_HINTS as readonly string[]).includes(error.hint ?? '')
      ? (error.hint as BlogHint)
      : undefined;
    return {
      ok: false,
      reason: 'invalid',
      ...(hint ? { hint } : {}),
      ...(error.message ? { message: error.message } : {}),
    };
  }
  if (!error.code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'unknown' };
}

const AdminRowSchema = z.object({
  id: z.uuid(),
  slug: SlugSchema,
  title: z.string(),
  summary: z.string(),
  body_md: z.string(),
  author_name: z.string(),
  status: z.enum(['draft', 'published']),
  published_at: DbTimestampSchema.nullable(),
  created_at: DbTimestampSchema,
  updated_at: DbTimestampSchema,
});

export interface AdminBlogPost {
  id: string;
  slug: string;
  title: string;
  summary: string;
  bodyMd: string;
  authorName: string;
  status: 'draft' | 'published';
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BlogPostInput {
  slug: string;
  title: string;
  summary: string;
  bodyMd: string;
  authorName: string;
}

export async function listAdminBlogPosts(
  cloud: BlogCloud,
): Promise<BlogAdminResult<AdminBlogPost[]>> {
  try {
    const reply = await cloud.rpc('admin_list_blog_posts');
    if (reply.error) return adminFailure(reply.error);
    const parsed = z.array(AdminRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'unknown' };
    return {
      ok: true,
      value: parsed.data.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        summary: row.summary,
        bodyMd: row.body_md,
        authorName: row.author_name,
        status: row.status,
        publishedAt: row.published_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
    };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Crea una entrada en borrador (id null) o edita una. Devuelve su id */
export async function saveBlogPost(
  cloud: BlogCloud,
  id: string | null,
  input: BlogPostInput,
): Promise<BlogAdminResult<string>> {
  try {
    const reply = await cloud.rpc('admin_save_blog_post', {
      p_id: id,
      p_slug: input.slug,
      p_title: input.title,
      p_summary: input.summary,
      p_body: input.bodyMd,
      p_author: input.authorName,
    });
    if (reply.error) return adminFailure(reply.error);
    const saved = z.uuid().safeParse(reply.data);
    return saved.success ? { ok: true, value: saved.data } : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Publica o regresa a borrador. Devuelve si cambió algo */
export async function setBlogPostStatus(
  cloud: BlogCloud,
  id: string,
  status: 'draft' | 'published',
): Promise<BlogAdminResult<boolean>> {
  try {
    const reply = await cloud.rpc('admin_set_blog_post_status', { p_id: id, p_status: status });
    if (reply.error) return adminFailure(reply.error);
    return typeof reply.data === 'boolean'
      ? { ok: true, value: reply.data }
      : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
