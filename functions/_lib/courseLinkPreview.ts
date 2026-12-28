// Vista previa propia de cada curso al compartir su enlace. La app pone el título, la descripción y la dirección
// canónica de la ficha con JavaScript (useDocumentHead), y WhatsApp, Facebook, X y los buscadores que no corren
// JavaScript solo ven las etiquetas fijas de index.html. Esta pieza corre en una Pages Function de Cloudflare
// (functions/cursos/[subjectSlug].ts) y, antes de servir el HTML de /cursos/<curso>, le cambia esas etiquetas por las
// del curso con HTMLRewriter.
//
// Reglas
// - Falla abierto. Sin las variables de Supabase, con un curso que no existe o no está publicado, con cualquier error
//   o si Supabase tarda más de COURSE_LOOKUP_TIMEOUT_MS, devuelve la página original sin tocar
// - Solo lee lo que ya lee el catálogo sin sesión, con la llave pública: el título y la descripción de la materia
//   publicada y cuántas unidades y clases publicadas tiene. Nunca precios ni productos. La descripción sigue la regla
//   de la ficha (src/features/catalog/next/courseMeta.ts), que no lleva precio
// - No toca los encabezados de la respuesta, salvo ETag y Content-Length, que dejan de valer cuando cambia el HTML. La
//   política de seguridad, HSTS y los demás encabezados de _headers llegan intactos, porque context.next() le pide la
//   página a env.ASSETS, que aplica las reglas de _headers (developers.cloudflare.com/pages/functions/api-reference)
// - Pages empaqueta la función con su propio esbuild, aparte de Vite. Por eso todo lo que importa, también lo de src, va
//   con rutas relativas y sin el alias @/, y nada depende de import.meta.env (audience.ts, por la marca, ya cae a
//   pregrado sin él). Lo cuida la prueba que recorre las importaciones
import {
  courseMetaDescription,
  courseMetaTitle,
} from '../../src/features/catalog/next/courseMeta.ts';

/**
 * La dirección pública, sin www. Es DEFAULT_SHARE_SITE de scripts/site-files.ts, la misma de la imagen para compartir
 * (lo cuida la prueba). Va escrita aquí porque la función no carga ese archivo, que trae la marca y las pantallas
 */
export const CANONICAL_ORIGIN = 'https://studiare.com.mx';

/**
 * La ruta de la ficha de un curso. Es contentLaneText.paths.subject, la del router (lo cuida la prueba). No se importa
 * de ahí para no meter a la función ese archivo de textos tan grande y que cambia tan seguido
 */
export const COURSE_PATH_TEMPLATE = '/cursos/:subjectSlug';

/** Lo más que se espera a Supabase. Pasado ese tiempo la página sale sin tocar */
export const COURSE_LOOKUP_TIMEOUT_MS = 1500;

/**
 * Las variables del proyecto de Pages de donde salen la dirección y la llave pública de Supabase. Son las mismas con las
 * que Cloudflare construye la app, y Pages también se las pasa a las funciones en context.env. Las dos son públicas por
 * diseño (viajan en el JavaScript de la app). En las vistas previas por rama no existen y la función no hace nada
 */
export const SUPABASE_URL_ENV = 'VITE_SUPABASE_URL';
export const SUPABASE_KEY_ENV = 'VITE_SUPABASE_ANON_KEY';

/** Un slug de materia. El mismo patrón y tope que CatalogSlugSchema (src/data/schemas/catalog.ts) */
const COURSE_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const COURSE_SLUG_MAX = 80;

/** Lo público de un curso que necesita la vista previa. Sin precio */
export interface PublicCourse {
  slug: string;
  title: string;
  description: string;
  units: number;
  lessons: number;
}

export interface SupabasePublicConfig {
  /** Solo el origen, https://<proyecto>.supabase.co */
  origin: string;
  /** La llave pública, anon (un JWT) o sb_publishable_ */
  key: string;
}

/** Lo que la vista previa pone en el HTML */
export interface CourseHeadTags {
  /** El de la pestaña y og:title */
  title: string;
  /** La descripción, og:description y twitter:description */
  description: string;
  /** canonical y og:url */
  canonical: string;
}

// Lo mínimo de HTMLRewriter que se usa, para tipar sin traer los tipos de Workers al repositorio. El HTMLRewriter de
// Cloudflare cumple esta forma (developers.cloudflare.com/workers/runtime-apis/html-rewriter)
export interface ContentOptions {
  html: boolean;
}
export interface RewriterEndTag {
  before(content: string, options?: ContentOptions): unknown;
}
export interface RewriterElement {
  replace(content: string, options?: ContentOptions): unknown;
  setInnerContent(content: string, options?: ContentOptions): unknown;
  onEndTag(handler: (end: RewriterEndTag) => void): void;
}
export interface RewriterHandlers {
  element: (element: RewriterElement) => void;
}
export interface Rewriter {
  on(selector: string, handlers: RewriterHandlers): Rewriter;
  transform(response: Response): Response;
}

/** Lo que usa la función del contexto que le da Pages (EventContext) */
export interface CoursePreviewContext {
  request: Request;
  params: Readonly<Record<string, string | string[] | undefined>>;
  env: Readonly<Record<string, unknown>>;
  next: () => Promise<Response>;
}

export interface CoursePreviewDeps {
  createRewriter: () => Rewriter;
  /** fetch de la plataforma. Se cambia en las pruebas */
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

/** Si el valor es un slug de materia válido */
export function isCourseSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= COURSE_SLUG_MAX && COURSE_SLUG.test(value);
}

/** La dirección y la llave pública de Supabase desde las variables, o null si falta alguna o no es https */
export function supabaseConfigOf(
  env: Readonly<Record<string, unknown>>,
): SupabasePublicConfig | null {
  const rawUrl = env[SUPABASE_URL_ENV];
  const rawKey = env[SUPABASE_KEY_ENV];
  if (typeof rawUrl !== 'string' || typeof rawKey !== 'string') return null;
  const key = rawKey.trim();
  if (key === '') return null;
  try {
    const url = new URL(rawUrl.trim());
    return url.protocol === 'https:' ? { origin: url.origin, key } : null;
  } catch {
    return null;
  }
}

/** La ruta de la ficha de un curso, con la misma plantilla que usa el router */
export function coursePagePath(slug: string): string {
  return COURSE_PATH_TEMPLATE.replace(':subjectSlug', encodeURIComponent(slug));
}

/**
 * La consulta a la API REST de Supabase. La materia publicada con ese slug y, dentro, sus unidades publicadas con sus
 * clases publicadas, solo para contarlas. Son las mismas columnas y filtros que el catálogo sin sesión
 * (src/data/catalog/storeCatalog.ts), que anon ya puede leer. Nada de productos ni precios
 */
export function courseQueryUrl(origin: string, slug: string): string {
  const query = new URLSearchParams({
    select: 'title,description,blocks(id,lessons(id))',
    slug: `eq.${slug}`,
    status: 'eq.published',
    'blocks.status': 'eq.published',
    'blocks.lessons.status': 'eq.published',
    limit: '1',
  });
  return `${origin}/rest/v1/subjects?${query.toString()}`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** El curso desde la respuesta de la consulta, o null si no hay exactamente uno o no tiene la forma esperada */
export function parseCourseRows(slug: string, body: unknown): PublicCourse | null {
  if (!Array.isArray(body) || body.length !== 1) return null;
  const [row] = body as unknown[];
  if (!isRecord(row)) return null;
  const { title, description, blocks } = row;
  if (typeof title !== 'string' || title.trim() === '') return null;
  if (typeof description !== 'string' || !Array.isArray(blocks)) return null;
  let lessons = 0;
  for (const block of blocks as unknown[]) {
    if (!isRecord(block) || !Array.isArray(block.lessons)) return null;
    lessons += block.lessons.length;
  }
  return { slug, title: title.trim(), description, units: blocks.length, lessons };
}

/**
 * Corre work con un tope de tiempo. Al vencerse cancela lo que va en curso y da null. Un error también da null. No
 * depende de que fetch respete la cancelación
 */
async function withDeadline<T>(
  work: (signal: AbortSignal) => Promise<T>,
  ms: number,
): Promise<T | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, ms);
  });
  try {
    return await Promise.race([work(controller.signal).catch(() => null), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * El curso público, o null si no existe, no está publicado, falla la consulta o tarda de más. Manda la llave solo en
 * apikey, sin authorization, y así vale para las dos formas de llave (anon y sb_publishable_). PostgREST la atiende como
 * anon, igual que al catálogo sin sesión
 */
export async function loadPublicCourse(
  config: SupabasePublicConfig,
  slug: string,
  {
    fetchFn = fetch,
    timeoutMs = COURSE_LOOKUP_TIMEOUT_MS,
  }: Pick<CoursePreviewDeps, 'fetchFn' | 'timeoutMs'> = {},
): Promise<PublicCourse | null> {
  return withDeadline(async (signal) => {
    const response = await fetchFn(courseQueryUrl(config.origin, slug), {
      headers: { apikey: config.key, accept: 'application/json' },
      signal,
    });
    if (!response.ok) return null;
    return parseCourseRows(slug, await response.json());
  }, timeoutMs);
}

/** Las etiquetas de un curso. Mismo título que la pestaña y misma descripción que la ficha en el navegador */
export function courseHeadTags(course: PublicCourse, origin = CANONICAL_ORIGIN): CourseHeadTags {
  return {
    title: courseMetaTitle(course.title),
    description: courseMetaDescription(course),
    canonical: `${origin}${coursePagePath(course.slug)}`,
  };
}

/** Escapa un texto para un atributo entre comillas dobles */
export function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

const metaTag = (attribute: 'name' | 'property', key: string, content: string): string =>
  `<meta ${attribute}="${key}" content="${escapeAttribute(content)}" />`;
const canonicalTag = (href: string): string =>
  `<link rel="canonical" href="${escapeAttribute(href)}" />`;

/**
 * Registra en el rewriter los cambios del <head>, solo en hijos directos de <head> (un <title> dentro de un SVG no
 * cuenta). Las etiquetas que ya existen se reemplazan completas, con su valor escapado aquí (HTMLRewriter no escapa & en
 * setAttribute). Las de twitter solo si el HTML ya las trae, porque X toma og:title y og:description si faltan.
 * canonical y og:url se agregan al final del <head> si no venían, que es lo de hoy mientras el build no trae SITE_URL
 */
export function applyCourseHead(rewriter: Rewriter, tags: CourseHeadTags): Rewriter {
  let hasCanonical = false;
  let hasOgUrl = false;
  const replaceWith =
    (html: string, mark?: () => void): RewriterHandlers['element'] =>
    (element) => {
      element.replace(html, { html: true });
      mark?.();
    };
  return rewriter
    .on('head', {
      element: (head) => {
        head.onEndTag((end) => {
          const missing = [
            hasCanonical ? '' : canonicalTag(tags.canonical),
            hasOgUrl ? '' : metaTag('property', 'og:url', tags.canonical),
          ].filter((tag) => tag !== '');
          if (missing.length > 0) end.before(missing.join(''), { html: true });
        });
      },
    })
    .on('head > title', {
      element: (title) => {
        title.setInnerContent(tags.title, { html: false });
      },
    })
    .on('head > meta[name="description"]', {
      element: replaceWith(metaTag('name', 'description', tags.description)),
    })
    .on('head > meta[property="og:title"]', {
      element: replaceWith(metaTag('property', 'og:title', tags.title)),
    })
    .on('head > meta[property="og:description"]', {
      element: replaceWith(metaTag('property', 'og:description', tags.description)),
    })
    .on('head > meta[name="twitter:title"]', {
      element: replaceWith(metaTag('name', 'twitter:title', tags.title)),
    })
    .on('head > meta[name="twitter:description"]', {
      element: replaceWith(metaTag('name', 'twitter:description', tags.description)),
    })
    .on('head > meta[property="og:url"]', {
      element: replaceWith(metaTag('property', 'og:url', tags.canonical), () => {
        hasOgUrl = true;
      }),
    })
    .on('head > link[rel="canonical"]', {
      element: replaceWith(canonicalTag(tags.canonical), () => {
        hasCanonical = true;
      }),
    });
}

/** Solo se reescribe una página HTML que salió bien. Un 304, un 404 o un archivo que no es HTML pasan tal cual */
export function isRewritableHtml(response: Response): boolean {
  const type = response.headers.get('content-type') ?? '';
  return response.status === 200 && response.body !== null && /^text\/html\b/i.test(type);
}

/**
 * La ficha de /cursos/<curso> con las etiquetas de ese curso. Pide la página y el curso al mismo tiempo, así la espera
 * es la mayor de las dos y no su suma. Cualquier cosa fuera de lo esperado devuelve la página original sin tocar
 */
export async function courseLinkPreview(
  context: CoursePreviewContext,
  deps: CoursePreviewDeps,
): Promise<Response> {
  const slug = context.params.subjectSlug;
  const config = supabaseConfigOf(context.env);
  if (!isCourseSlug(slug) || config === null) return context.next();

  const [page, course] = await Promise.all([context.next(), loadPublicCourse(config, slug, deps)]);
  if (course === null || !isRewritableHtml(page)) return page;

  try {
    const rewritten = applyCourseHead(deps.createRewriter(), courseHeadTags(course)).transform(
      page,
    );
    const headers = new Headers(rewritten.headers);
    headers.delete('etag');
    headers.delete('content-length');
    return new Response(rewritten.body, {
      status: rewritten.status,
      statusText: rewritten.statusText,
      headers,
    });
  } catch {
    return page;
  }
}
