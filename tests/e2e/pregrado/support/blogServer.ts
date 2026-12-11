// Servidor simulado del blog para las pruebas de punta a punta. Contesta solo las cinco funciones del blog y deja pasar
// todo lo demás al servidor de cursos (route.fallback). Todo el contenido es de relleno, con etiqueta de prueba
import type { BrowserContext, Request } from '@playwright/test';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';

export interface FakeBlogPost {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body_md: string;
  author_name: string;
  status: 'draft' | 'published';
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlogServer {
  posts: FakeBlogPost[];
  /** Hace que el servidor conteste como si no tuviera las funciones del blog */
  setMissing: (missing: boolean) => void;
}

const NAMES = new Set([
  'public_blog_posts',
  'public_blog_post',
  'admin_list_blog_posts',
  'admin_save_blog_post',
  'admin_set_blog_post_status',
]);

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

const cors = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  vary: 'origin',
});

export const seedPost = (n: number, patch: Partial<FakeBlogPost> = {}): FakeBlogPost => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  slug: `entrada-de-prueba-${String(n)}`,
  title: `Entrada de prueba ${String(n)}`,
  summary: `Resumen de relleno ${String(n)} (prueba)`,
  body_md: `## Subtítulo de prueba\n\nTexto de relleno de la entrada ${String(n)}, solo de **prueba**.`,
  author_name: 'Autor de prueba',
  status: 'published',
  published_at: `2026-12-${String(10 + n).padStart(2, '0')}T12:00:00+00:00`,
  created_at: '2026-12-10T12:00:00+00:00',
  updated_at: `2026-12-${String(10 + n).padStart(2, '0')}T12:00:00+00:00`,
  ...patch,
});

export async function installBlogServer(
  context: BrowserContext,
  initial: FakeBlogPost[],
): Promise<BlogServer> {
  const server: BlogServer = { posts: [...initial], setMissing: () => undefined };
  let missing = false;
  server.setMissing = (value) => {
    missing = value;
  };
  let counter = 100;

  await context.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    if (!NAMES.has(name) || request.method() !== 'POST') {
      await route.fallback();
      return;
    }
    const headers = { ...cors(request), 'content-type': 'application/json' };
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, headers, body: JSON.stringify(body) });
    if (missing) {
      await json({ code: 'PGRST202', message: 'Could not find the function' }, 404);
      return;
    }
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    const published = () =>
      server.posts
        .filter((post) => post.status === 'published')
        .sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''));
    switch (name) {
      case 'public_blog_posts': {
        const before = typeof args.p_before === 'string' ? args.p_before : null;
        const limit = typeof args.p_limit === 'number' ? args.p_limit : 12;
        const rows = published()
          .filter((post) => before === null || (post.published_at ?? '') < before)
          .slice(0, limit)
          .map((post) => ({
            slug: post.slug,
            title: post.title,
            summary: post.summary,
            author_name: post.author_name,
            published_at: post.published_at,
          }));
        await json(rows);
        return;
      }
      case 'public_blog_post': {
        const slug = str(args.p_slug).trim().toLowerCase();
        const post = published().find((candidate) => candidate.slug === slug);
        await json(post ? [post] : []);
        return;
      }
      case 'admin_list_blog_posts':
        await json(server.posts);
        return;
      case 'admin_save_blog_post': {
        const slug = str(args.p_slug);
        if (server.posts.some((post) => post.slug === slug && post.id !== args.p_id)) {
          await json({ code: '22023', message: 'blog', hint: 'slug_taken', details: null }, 400);
          return;
        }
        const now = new Date().toISOString();
        const fields = {
          slug,
          title: str(args.p_title),
          summary: str(args.p_summary),
          body_md: str(args.p_body),
          author_name: str(args.p_author),
          updated_at: now,
        };
        const existing = server.posts.find((post) => post.id === args.p_id);
        if (existing) {
          Object.assign(existing, fields);
          await json(existing.id);
          return;
        }
        counter += 1;
        const created: FakeBlogPost = {
          id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
          status: 'draft',
          published_at: null,
          created_at: now,
          ...fields,
        };
        server.posts.push(created);
        await json(created.id);
        return;
      }
      default: {
        const post = server.posts.find((candidate) => candidate.id === args.p_id);
        if (!post) {
          await json({ code: '22023', message: 'blog', hint: 'not_found', details: null }, 400);
          return;
        }
        const next = args.p_status === 'published' ? 'published' : 'draft';
        const changed = post.status !== next;
        post.status = next;
        post.published_at = next === 'published' ? new Date().toISOString() : null;
        await json(changed);
      }
    }
  });
  return server;
}
