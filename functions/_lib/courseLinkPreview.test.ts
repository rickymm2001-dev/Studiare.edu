// La vista previa de cada curso al compartir su enlace (Pages Function de /cursos/<curso>). HTMLRewriter solo existe en
// Cloudflare, así que aquí lo reemplaza un doble chico que entiende los selectores que usa la función. Se prueba que
// falla abierto (la página original, el mismo objeto, sin tocar), que pone las etiquetas del curso con su valor
// escapado, que no toca los encabezados de seguridad y que la función se puede empaquetar fuera de Vite.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SHARE_SITE } from '../../scripts/site-files.ts';
import { BRAND } from '../../src/config/brand.ts';
import {
  courseMetaDescription,
  courseMetaTitle,
} from '../../src/features/catalog/next/courseMeta.ts';
import { contentLaneText } from '../../src/i18n/lanes/content.ts';
import * as courseRoute from '../cursos/[subjectSlug].ts';
import {
  CANONICAL_ORIGIN,
  COURSE_LOOKUP_TIMEOUT_MS,
  COURSE_PATH_TEMPLATE,
  courseHeadTags,
  courseLinkPreview,
  courseQueryUrl,
  escapeAttribute,
  isCourseSlug,
  parseCourseRows,
  SUPABASE_KEY_ENV,
  SUPABASE_URL_ENV,
  supabaseConfigOf,
  type CoursePreviewContext,
  type Rewriter,
  type RewriterElement,
  type RewriterEndTag,
  type RewriterHandlers,
} from './courseLinkPreview.ts';

const ROOT = resolve(import.meta.dirname, '..', '..');
const SUPABASE = 'https://proyecto-de-prueba.supabase.co';
const PUBLIC_KEY = 'llave-publica-de-prueba';
const ENV = { [SUPABASE_URL_ENV]: SUPABASE, [SUPABASE_KEY_ENV]: PUBLIC_KEY };
const CSP = "default-src 'self'; frame-ancestors 'none'";

/**
 * El <head> de index.html como sale hoy del build de producción, sin SITE_URL. og:site_name lleva la marca sola y el
 * título y og:title el título fijo que vende (BRAND.title, scripts/site-files.ts)
 */
const HOME_TITLE = `    <title>${BRAND.title}</title>`;
const PAGE = [
  '<!doctype html>',
  '<html lang="es-MX">',
  '  <head>',
  '    <meta charset="UTF-8" />',
  `    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
  '    <meta name="description" content="Studiare, el entorno de estudio." />',
  '    <meta property="og:type" content="website" />',
  '    <meta property="og:site_name" content="Studiare" />',
  `    <meta property="og:title" content="${BRAND.title}" />`,
  '    <meta property="og:description" content="Studiare, el entorno de estudio." />',
  '    <meta property="og:image" content="https://studiare.com.mx/og-image.png" />',
  '    <meta property="og:image:alt" content="La portada de Studiare" />',
  '    <meta name="twitter:card" content="summary_large_image" />',
  '    <meta name="twitter:image:alt" content="La portada de Studiare" />',
  HOME_TITLE,
  '  </head>',
  '  <body>',
  '    <div id="root"></div>',
  '    <svg><title>Icono</title></svg>',
  '  </body>',
  '</html>',
].join('\n');

/** El mismo <head> de un build con SITE_URL, que ya trae canonical, og:url y twitter:title de la portada */
const PAGE_WITH_SITE = PAGE.replace(
  HOME_TITLE,
  [
    '    <link rel="canonical" href="https://studiare.com.mx/" />',
    '    <meta property="og:url" content="https://studiare.com.mx/" />',
    `    <meta name="twitter:title" content="${BRAND.title}" />`,
    HOME_TITLE,
  ].join('\n'),
);

const ANATOMY_ROWS = [
  {
    title: 'Anatomía II',
    description: '',
    blocks: [
      { id: 'b1', lessons: [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }] },
      { id: 'b2', lessons: [{ id: 'l4' }] },
    ],
  },
];

// ---------------------------------------------------------------------------------------- doble de HTMLRewriter

const escapeText = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

interface Edit {
  start: number;
  end: number;
  text: string;
}

/**
 * Aplica los manejadores como HTMLRewriter: primero el de <head> (que deja su manejador de cierre), luego cada
 * selector sobre los hijos directos de <head> y al final el cierre de </head>. Solo entiende head, head > title y
 * head > etiqueta[atributo="valor"], que son los que usa la función. Un selector que no conoce hace fallar la prueba
 */
function rewriteHtml(
  html: string,
  handlers: { selector: string; element: RewriterHandlers['element'] }[],
): string {
  const headOpen = html.indexOf('<head>');
  const headClose = html.indexOf('</head>');
  if (headOpen < 0 || headClose < 0) return html;
  const edits: Edit[] = [];
  const endHandlers: ((end: RewriterEndTag) => void)[] = [];
  const unsupported = (): never => {
    throw new Error('operación que el doble no conoce');
  };

  for (const { selector, element } of handlers) {
    if (selector !== 'head') continue;
    element({
      replace: unsupported,
      setInnerContent: unsupported,
      onEndTag: (h) => endHandlers.push(h),
    });
  }
  for (const { selector, element } of handlers) {
    if (selector === 'head') continue;
    if (selector === 'head > title') {
      const match = /<title>([\s\S]*?)<\/title>/.exec(html.slice(headOpen, headClose));
      if (!match) continue;
      const innerStart = headOpen + match.index + '<title>'.length;
      element({
        replace: unsupported,
        onEndTag: unsupported,
        setInnerContent: (content, options) => {
          edits.push({
            start: innerStart,
            end: innerStart + (match[1] ?? '').length,
            text: options?.html === true ? content : escapeText(content),
          });
        },
      });
      continue;
    }
    const parsed = /^head > (meta|link)\[([a-z-]+)="([^"]+)"\]$/.exec(selector);
    if (!parsed) throw new Error(`selector que el doble no conoce: ${selector}`);
    const [, tag = '', attribute = '', value = ''] = parsed;
    const tagPattern = new RegExp(`<${tag}\\b[^>]*>`, 'g');
    for (const found of html.slice(headOpen, headClose).matchAll(tagPattern)) {
      if (!found[0].includes(`${attribute}="${value}"`)) continue;
      const start = headOpen + found.index;
      const target: RewriterElement = {
        setInnerContent: unsupported,
        onEndTag: unsupported,
        replace: (content, options) => {
          edits.push({
            start,
            end: start + found[0].length,
            text: options?.html === true ? content : escapeText(content),
          });
        },
      };
      element(target);
    }
  }
  for (const handler of endHandlers) {
    handler({
      before: (content, options) => {
        edits.push({
          start: headClose,
          end: headClose,
          text: options?.html === true ? content : escapeText(content),
        });
      },
    });
  }
  return [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), html);
}

class FakeRewriter implements Rewriter {
  readonly handlers: { selector: string; element: RewriterHandlers['element'] }[] = [];

  on(selector: string, handlers: RewriterHandlers): Rewriter {
    this.handlers.push({ selector, element: handlers.element });
    return this;
  }

  transform(response: Response): Response {
    const text = response.text().then((html) => rewriteHtml(html, this.handlers));
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(new TextEncoder().encode(await text));
        controller.close();
      },
    });
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  }
}

// ---------------------------------------------------------------------------------------------------- armado

function page(html = PAGE, init: { status?: number; type?: string } = {}): Response {
  return new Response(init.status === 304 ? null : html, {
    status: init.status ?? 200,
    headers: {
      'content-type': init.type ?? 'text/html; charset=utf-8',
      'content-security-policy': CSP,
      'strict-transport-security': 'max-age=31536000',
      'x-frame-options': 'DENY',
      'cache-control': 'public, max-age=0, must-revalidate',
      etag: '"etiqueta-de-index"',
      'content-length': String(html.length),
    },
  });
}

interface SetupOptions {
  params?: CoursePreviewContext['params'];
  env?: CoursePreviewContext['env'];
  served?: Response;
  reply?: () => Promise<Response>;
  timeoutMs?: number;
}

function setup({
  params = { subjectSlug: 'anatomia-ii' },
  env = ENV,
  served = page(),
  reply = () => Promise.resolve(Response.json(ANATOMY_ROWS)),
  timeoutMs = COURSE_LOOKUP_TIMEOUT_MS,
}: SetupOptions = {}) {
  const next = vi.fn(() => Promise.resolve(served));
  const fetchFn = vi.fn<typeof fetch>(() => reply());
  const createRewriter = vi.fn(() => new FakeRewriter());
  const context: CoursePreviewContext = {
    request: new Request('https://studiare.com.mx/cursos/curso'),
    params,
    env,
    next,
  };
  const run = () => courseLinkPreview(context, { createRewriter, fetchFn, timeoutMs });
  return { run, next, fetchFn, createRewriter, served };
}

const count = (text: string, needle: string): number => text.split(needle).length - 1;

// ---------------------------------------------------------------------------------------------------- pruebas

describe('las piezas puras', () => {
  it('acepta solo slugs de materia, con el patrón y el tope de CatalogSlugSchema', () => {
    for (const slug of ['anatomia-ii', 'fisiologia-2026-f6859a', 'a', 'x'.repeat(80)]) {
      expect(isCourseSlug(slug), slug).toBe(true);
    }
    for (const slug of [
      '',
      'Anatomia',
      'anatomia--ii',
      '-a',
      'a-',
      '../admin',
      'a b',
      'x'.repeat(81),
      ['a'],
      undefined,
    ]) {
      expect(isCourseSlug(slug), String(slug)).toBe(false);
    }
  });

  it('lee la dirección y la llave pública de las variables, solo con https y sin espacios', () => {
    expect(
      supabaseConfigOf({
        [SUPABASE_URL_ENV]: ` ${SUPABASE}/rest/v1/ `,
        [SUPABASE_KEY_ENV]: ` ${PUBLIC_KEY} `,
      }),
    ).toEqual({ origin: SUPABASE, key: PUBLIC_KEY });
    expect(supabaseConfigOf({})).toBeNull();
    expect(supabaseConfigOf({ [SUPABASE_URL_ENV]: SUPABASE })).toBeNull();
    expect(supabaseConfigOf({ [SUPABASE_URL_ENV]: SUPABASE, [SUPABASE_KEY_ENV]: '  ' })).toBeNull();
    expect(
      supabaseConfigOf({ ...ENV, [SUPABASE_URL_ENV]: 'http://proyecto.supabase.co' }),
    ).toBeNull();
    expect(supabaseConfigOf({ ...ENV, [SUPABASE_URL_ENV]: 'no es una dirección' })).toBeNull();
    expect(supabaseConfigOf({ ...ENV, [SUPABASE_KEY_ENV]: 42 })).toBeNull();
  });

  it('la consulta pide solo título, descripción y conteos de lo publicado, nunca productos ni precios', () => {
    const url = new URL(courseQueryUrl(SUPABASE, 'anatomia-ii'));
    expect(`${url.origin}${url.pathname}`).toBe(`${SUPABASE}/rest/v1/subjects`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      select: 'title,description,blocks(id,lessons(id))',
      slug: 'eq.anatomia-ii',
      status: 'eq.published',
      'blocks.status': 'eq.published',
      'blocks.lessons.status': 'eq.published',
      limit: '1',
    });
    expect(url.search).not.toMatch(/price|product|amount|instructor|legacy/i);
  });

  it('cuenta unidades y clases, y rechaza lo que no es exactamente un curso con su forma', () => {
    expect(parseCourseRows('anatomia-ii', ANATOMY_ROWS)).toEqual({
      slug: 'anatomia-ii',
      title: 'Anatomía II',
      description: '',
      units: 2,
      lessons: 4,
    });
    expect(parseCourseRows('x', [{ title: ' X ', description: 'D', blocks: [] }])).toEqual({
      slug: 'x',
      title: 'X',
      description: 'D',
      units: 0,
      lessons: 0,
    });
    for (const body of [
      [],
      [...ANATOMY_ROWS, ...ANATOMY_ROWS],
      {},
      null,
      'texto',
      [null],
      [{ title: '', description: '', blocks: [] }],
      [{ title: 'X', description: null, blocks: [] }],
      [{ title: 'X', description: '', blocks: null }],
      [{ title: 'X', description: '', blocks: [{ id: 'b' }] }],
      [{ title: 'X', description: '', blocks: ['b'] }],
    ]) {
      expect(parseCourseRows('x', body), JSON.stringify(body)).toBeNull();
    }
  });

  it('arma título, descripción y canonical con la misma regla que la ficha en el navegador', () => {
    const course = {
      slug: 'anatomia-ii',
      title: 'Anatomía II',
      description: '',
      units: 2,
      lessons: 17,
    };
    expect(courseHeadTags(course)).toEqual({
      title: courseMetaTitle('Anatomía II'),
      description: courseMetaDescription(course),
      canonical: 'https://studiare.com.mx/cursos/anatomia-ii',
    });
    expect(courseHeadTags(course).description).toBe(
      'Anatomía II en Studiare. 2 unidades y 17 clases en video, con cuestionarios, apuntes y repaso espaciado.',
    );
  });

  it('escapa los cuatro caracteres que rompen un atributo entre comillas', () => {
    expect(escapeAttribute('A & B "C" <d>')).toBe('A &amp; B &quot;C&quot; &lt;d&gt;');
  });
});

describe('falla abierto, la página original sin tocar', () => {
  it('sin las variables de Supabase (vistas previas por rama) no consulta nada', async () => {
    const { run, served, fetchFn, createRewriter, next } = setup({ env: {} });
    expect(await run()).toBe(served);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(createRewriter).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('con un slug que no es de curso no consulta nada', async () => {
    for (const params of [
      { subjectSlug: 'Anatomia' },
      { subjectSlug: '..' },
      { subjectSlug: 'a b' },
      { subjectSlug: ['a', 'b'] },
      {},
    ]) {
      const { run, served, fetchFn } = setup({ params });
      expect(await run(), JSON.stringify(params)).toBe(served);
      expect(fetchFn).not.toHaveBeenCalled();
    }
  });

  it('con un curso que no existe o no está publicado', async () => {
    const { run, served, createRewriter } = setup({
      reply: () => Promise.resolve(Response.json([])),
    });
    expect(await run()).toBe(served);
    expect(createRewriter).not.toHaveBeenCalled();
  });

  it('si Supabase responde con error, con algo que no es JSON o si la consulta revienta', async () => {
    const replies = [
      () => Promise.resolve(Response.json({ message: 'fallo' }, { status: 500 })),
      () => Promise.resolve(Response.json({ code: 'PGRST201' }, { status: 300 })),
      () => Promise.resolve(new Response('<html>no es JSON</html>', { status: 200 })),
      () => Promise.reject(new Error('sin red')),
    ];
    for (const reply of replies) {
      const { run, served } = setup({ reply });
      expect(await run()).toBe(served);
    }
  });

  it('si Supabase tarda más del tope, cancela la consulta y sirve la página', async () => {
    let signal: AbortSignal | undefined;
    const { run, served, fetchFn } = setup({ timeoutMs: 20 });
    fetchFn.mockImplementation((_url, init) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => undefined);
    });
    const started = Date.now();
    expect(await run()).toBe(served);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(signal?.aborted).toBe(true);
  });

  it('el tope de espera es de 1.5 s', () => {
    expect(COURSE_LOOKUP_TIMEOUT_MS).toBe(1500);
  });

  it('una respuesta que no es una página HTML con 200 pasa tal cual', async () => {
    for (const served of [
      page(PAGE, { status: 404 }),
      page(PAGE, { status: 304 }),
      page('{"a":1}', { type: 'application/json' }),
    ]) {
      const { run, createRewriter } = setup({ served });
      expect(await run()).toBe(served);
      expect(createRewriter).not.toHaveBeenCalled();
    }
  });

  it('si el rewriter falla al armarse', async () => {
    const { run, served, createRewriter } = setup();
    createRewriter.mockImplementation(() => {
      throw new Error('sin HTMLRewriter');
    });
    expect(await run()).toBe(served);
  });
});

describe('con el curso publicado', () => {
  it('pone el título, la descripción, Open Graph y la dirección canónica del curso', async () => {
    const { run, next, fetchFn } = setup();
    const response = await run();
    const html = await response.text();
    const description = courseMetaDescription({
      title: 'Anatomía II',
      description: '',
      units: 2,
      lessons: 4,
    });
    const canonical = 'https://studiare.com.mx/cursos/anatomia-ii';

    expect(html).toContain('<title>Anatomía II · Studiare</title>');
    expect(html).toContain(`<meta name="description" content="${description}" />`);
    expect(html).toContain('<meta property="og:title" content="Anatomía II · Studiare" />');
    expect(html).toContain(`<meta property="og:description" content="${description}" />`);
    expect(html).toContain(
      `<link rel="canonical" href="${canonical}" /><meta property="og:url" content="${canonical}" /></head>`,
    );
    // Lo demás del <head> y del cuerpo no cambia
    expect(html).toContain(
      '<meta property="og:image" content="https://studiare.com.mx/og-image.png" />',
    );
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    expect(html).toContain('<svg><title>Icono</title></svg>');
    expect(html).not.toContain('Studiare, el entorno de estudio.');
    expect(count(html, '<title>')).toBe(2);
    // El título fijo de la portada se va, y la marca sola y el texto de la imagen se quedan
    expect(html).not.toContain(BRAND.title);
    expect(html).toContain('<meta property="og:site_name" content="Studiare" />');
    expect(html).toContain('<meta name="twitter:image:alt" content="La portada de Studiare" />');

    // Pidió la página una vez y el curso con la llave pública solo en apikey
    expect(next).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe(courseQueryUrl(SUPABASE, 'anatomia-ii'));
    const headers = new Headers(init?.headers);
    expect(headers.get('apikey')).toBe(PUBLIC_KEY);
    expect(headers.has('authorization')).toBe(false);
  });

  it('conserva el estado y los encabezados de seguridad, y quita los que dejan de valer', async () => {
    const response = await setup().run();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toBe(CSP);
    expect(response.headers.get('strict-transport-security')).toBe('max-age=31536000');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.has('etag')).toBe(false);
    expect(response.headers.has('content-length')).toBe(false);
  });

  it('con SITE_URL reemplaza canonical, og:url y twitter:title de la portada sin duplicarlos', async () => {
    const html = await (await setup({ served: page(PAGE_WITH_SITE) }).run()).text();
    const canonical = 'https://studiare.com.mx/cursos/anatomia-ii';
    expect(count(html, 'rel="canonical"')).toBe(1);
    expect(count(html, 'property="og:url"')).toBe(1);
    expect(html).toContain(`<link rel="canonical" href="${canonical}" />`);
    expect(html).toContain(`<meta property="og:url" content="${canonical}" />`);
    expect(html).toContain('<meta name="twitter:title" content="Anatomía II · Studiare" />');
    expect(html).not.toContain('https://studiare.com.mx/"');
  });

  it('usa la descripción propia recortada y escapa lo que escribió el instructor', async () => {
    const own = `Curso "práctico" de A & B <con> esquemas. ${'Mucho texto de relleno. '.repeat(20)}`;
    const reply = () =>
      Promise.resolve(
        Response.json([{ title: 'Bio & "Química" <I>', description: own, blocks: [] }]),
      );
    const html = await (await setup({ reply }).run()).text();
    const description = courseMetaDescription({
      title: '',
      description: own,
      units: 0,
      lessons: 0,
    });
    expect(description.length).toBeLessThanOrEqual(160);
    expect(html).toContain(`<meta name="description" content="${escapeAttribute(description)}" />`);
    expect(html).toContain('<title>Bio &amp; "Química" &lt;I&gt; · Studiare</title>');
    expect(html).toContain(
      '<meta property="og:title" content="Bio &amp; &quot;Química&quot; &lt;I&gt; · Studiare" />',
    );
    expect(html).not.toContain('<I>');
  });
});

describe('la ruta de Cloudflare Pages', () => {
  const routeFile = join(
    ROOT,
    'functions',
    `${contentLaneText.paths.subject.replace(':subjectSlug', '[subjectSlug]')}.ts`,
  );

  it('vive en la misma ruta que la ficha del curso en el router (/cursos/:subjectSlug)', () => {
    expect(COURSE_PATH_TEMPLATE).toBe(contentLaneText.paths.subject);
    expect(existsSync(routeFile)).toBe(true);
  });

  it('solo atiende GET, así HEAD, POST y lo demás van directo a los archivos del sitio', () => {
    expect(Object.keys(courseRoute)).toEqual(['onRequestGet']);
  });

  it('sin las variables de Supabase la ruta entrega lo que da next(), sin usar HTMLRewriter', async () => {
    const served = page();
    const response = await courseRoute.onRequestGet({
      request: new Request('https://vista.studiare.pages.dev/cursos/anatomia-ii'),
      params: { subjectSlug: 'anatomia-ii' },
      env: {},
      next: () => Promise.resolve(served),
    });
    expect(response).toBe(served);
  });

  it('la dirección canónica es la pública de siempre, sin www', () => {
    expect(CANONICAL_ORIGIN).toBe(DEFAULT_SHARE_SITE);
    expect(CANONICAL_ORIGIN).toBe('https://studiare.com.mx');
  });

  it('todo lo que empaqueta Pages se importa con rutas relativas, sin el alias de Vite, Node ni paquetes', () => {
    // from '...' de import y export, e import '...' sin nombres
    const specifiers = (source: string): string[] =>
      [...source.matchAll(/\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm)].map(
        (match) => match[1] ?? match[2] ?? '',
      );
    const resolveFrom = (from: string, specifier: string): string | null => {
      const base = resolve(dirname(from), specifier);
      const candidates = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')];
      return candidates.find((path) => statSync(path, { throwIfNoEntry: false })?.isFile()) ?? null;
    };
    const seen = new Set<string>();
    const problems: string[] = [];
    const queue = [routeFile];
    while (queue.length > 0) {
      const file = queue.pop() ?? '';
      if (seen.has(file)) continue;
      seen.add(file);
      for (const specifier of specifiers(readFileSync(file, 'utf8'))) {
        const where = relative(ROOT, file);
        if (!specifier.startsWith('.')) {
          problems.push(`${where} importa ${specifier}`);
          continue;
        }
        const target = resolveFrom(file, specifier);
        if (target === null) problems.push(`${where} importa ${specifier}, que no existe`);
        else queue.push(target);
      }
    }
    expect(problems).toEqual([]);
    // Recorrió la ruta, su lógica y los textos que comparte con la ficha
    expect([...seen].map((file) => relative(ROOT, file).replaceAll('\\', '/')).sort()).toEqual(
      expect.arrayContaining([
        'functions/_lib/courseLinkPreview.ts',
        'functions/cursos/[subjectSlug].ts',
        'src/features/catalog/next/courseMeta.ts',
        'src/i18n/lanes/courseDetail.ts',
      ]),
    );
  });
});
