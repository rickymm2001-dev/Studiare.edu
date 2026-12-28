// Archivos y etiquetas del sitio que salen de la dirección pública (B17, 2.5 y 2.6 del plan de B17). Son
// funciones puras, sin Vite ni disco, para probarlas sin armar un build. vite.config.ts las llama al construir.
//
// La dirección pública llega en SITE_URL, que solo lee vite.config.ts. Con ella y con VITE_APP_ENV=production el
// sitio se deja indexar (robots.txt con Allow, sitemap.xml y canonical). En cualquier otro caso, o sea vista
// previa, demo, local o producción sin dirección, robots.txt pide que no se indexe nada y no hay sitemap.
// Así una vista previa o la demo vieja nunca compiten con el dominio de verdad en un buscador.
import { audienceOfBuild, type Audience } from '../src/config/audience.ts';
import { BRAND } from '../src/config/brand.ts';
import { SCREENS, type ScreenKey } from '../src/app/screens.ts';

/** Si el texto trae un espacio, un tabulador, un salto de línea u otro carácter de control */
function hasControlOrSpace(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * La dirección pública del sitio, normalizada: origen y, si la tiene, la ruta, sin diagonal final. https siempre,
 * y http solo en 127.0.0.1 o localhost para probar un build en la computadora. Sin usuario, consulta ni
 * fragmento. Una dirección rara da undefined, así una variable mal puesta no se cuela en el canonical ni en el
 * sitemap. La ruta existe porque la demo de GitHub Pages vive en /Studiare-ENARM
 */
export function siteUrlOf(value: string | undefined): string | undefined {
  const raw = (value ?? '').trim();
  // El analizador de URL borra en silencio tabuladores y saltos de línea, así que un valor con alguno se leería
  // como otra dirección (https://a.mx\nb se vuelve https://a.mxb). Se rechaza antes
  if (raw === '' || hasControlOrSpace(raw)) return undefined;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return undefined;
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
    return undefined;
  }
  const path = url.pathname.replace(/\/+$/, '');
  if (path !== '' && !/^\/[A-Za-z0-9._~\-/]*$/.test(path)) return undefined;
  return `${url.origin}${path}`;
}

/** Escapa un texto para usarlo literal dentro de una expresión regular */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Las rutas que el service worker nunca debe contestar con la app. Con el worker instalado, abrir en el navegador
 * /sitemap.xml, /robots.txt, /.well-known/security.txt o la imagen para compartir devolvería index.html en lugar del
 * archivo, porque el worker contesta cualquier navegación que no esté en esta lista con la aplicación. Buscadores,
 * Stripe y Apple no pasan por el worker, así que no afecta a la verificación del dominio ni al SEO, pero se nota al
 * revisar el sitio a mano. Solo van archivos con nombre fijo y la carpeta .well-known. No se usa una regla general
 * de "tiene extensión" porque las rutas de la app pueden traer puntos (la ficha de baja de los correos)
 *
 * base es la ruta donde vive la app, con diagonales en los dos extremos ("/" o "/Studiare-ENARM/"). Workbox prueba
 * estos patrones contra la ruta y la consulta, y los copia al worker como texto, así que van como RegExp ya armadas
 */
export function navigationDenylist(base: string): RegExp[] {
  const prefix = escapeRegExp(base);
  return [
    // Las llamadas al proxy de IA nunca se sirven desde caché
    /^\/api\//,
    new RegExp(
      `^${prefix}(?:robots\\.txt|version\\.json|sitemap\\.xml|security\\.txt|_headers|og-image\\.png)(?:\\?|$)`,
    ),
    // security.txt y el archivo con el que Apple verifica el dominio de las billeteras
    new RegExp(`^${prefix}\\.well-known/`),
  ];
}

/** Si el build es el del dominio de verdad: declarado producción y con una dirección pública válida */
export function isIndexableBuild(appEnv: string | undefined, siteUrl: string | undefined): boolean {
  return (appEnv ?? '').trim() === 'production' && siteUrlOf(siteUrl) !== undefined;
}

/**
 * Las pantallas que el sitemap anuncia en las dos audiencias: la portada. index.html es uno solo y su canonical fijo
 * apunta a la portada, así que una ruta solo entra al sitemap si su pantalla pone su propio canonical al abrirse
 * (useDocumentHead). La prueba de site-files.test.ts lo revisa ruta por ruta
 */
export const SITEMAP_SCREEN_KEYS = ['home'] as const satisfies readonly ScreenKey[];

/**
 * Las rutas públicas de pregrado que el sitemap suma a la portada. La tienda de cursos y las tres páginas legales, que
 * se leen sin cuenta y ponen su propio título, descripción y canonical. Van escritas aquí y no importadas de la app
 * porque este archivo también corre en Node sin Vite. La prueba revisa que coincidan con las rutas de la app y que
 * todas sean públicas.
 *
 * Las fichas /cursos/<slug> no van. Los cursos publicados viven en la base y el build no la consulta, así que el
 * buscador llega a ellas por los enlaces de /cursos, y cada ficha pone su canonical. Listarlas pide generar el sitemap
 * en el servidor (decisión 16 de docs/REPLANTEO_ESTRUCTURA.md).
 *
 * /blog tampoco va mientras su bandera nazca apagada en producción, porque apagada /blog lleva a la portada y el
 * sitemap anunciaría una página que no existe. SITEMAP_LISTS_BLOG se prende junto con esa bandera (lo cuida la prueba)
 */
export const SITEMAP_PREGRADO_PATHS = [
  '/cursos',
  '/privacidad',
  '/terminos',
  '/devoluciones',
] as const;

/** Si el sitemap de pregrado anuncia /blog. Va igual que el valor de producción de la bandera blog */
export const SITEMAP_LISTS_BLOG = false;

export const SITEMAP_BLOG_PATH = '/blog';

/** Las rutas del sitemap de una audiencia, con la portada primero. El ENARM, en pausa, conserva solo la portada */
export function sitemapPaths(
  audience: Audience = audienceOfBuild(),
  listsBlog: boolean = SITEMAP_LISTS_BLOG,
): string[] {
  const shared: string[] = SITEMAP_SCREEN_KEYS.map((key) => SCREENS[key].path);
  if (audience !== 'pregrado') return shared;
  return [...shared, ...SITEMAP_PREGRADO_PATHS, ...(listsBlog ? [SITEMAP_BLOG_PATH] : [])];
}

/**
 * Lo que robots.txt le prohíbe a los buscadores aunque haya sesión de por medio: las pantallas del equipo médico y
 * de administración y la baja de los recordatorios, que se abre con una ficha en el enlace del correo. La prueba
 * de este archivo revisa que cubra todas las pantallas de esas áreas, así una pantalla nueva no se queda fuera
 */
export const ROBOTS_DISALLOW = ['/admin', '/medico', '/correo/'] as const;

/** robots.txt. Sin dirección indexable pide que no se indexe nada y no menciona sitemap */
export function robotsTxt(site: string | undefined): string {
  if (site === undefined) return 'User-agent: *\nDisallow: /\n';
  return [
    'User-agent: *',
    'Allow: /',
    ...ROBOTS_DISALLOW.map((path) => `Disallow: ${path}`),
    '',
    `Sitemap: ${site}/sitemap.xml`,
    '',
  ].join('\n');
}

const xmlEscape = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

/** Las direcciones completas del sitemap, en el orden de sitemapPaths. Sin audiencia toma la de la construcción */
export function sitemapLocations(site: string, audience: Audience = audienceOfBuild()): string[] {
  return sitemapPaths(audience).map((path) => (path === '/' ? `${site}/` : `${site}${path}`));
}

/** sitemap.xml con las rutas de sitemapPaths. lastmod es el día del build, en UTC */
export function sitemapXml(
  site: string,
  now: Date,
  audience: Audience = audienceOfBuild(),
): string {
  const lastmod = now.toISOString().slice(0, 10);
  const urls = sitemapLocations(site, audience).map(
    (loc) =>
      `  <url>\n    <loc>${xmlEscape(loc)}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`,
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

/**
 * El correo de soporte si tiene forma de correo y nada que rompa una línea. Es público por diseño, igual que en
 * el aviso de privacidad. Un valor raro no escribe security.txt en lugar de escribirlo con basura
 */
export function supportEmailOf(value: string | undefined): string | undefined {
  const email = (value ?? '').trim();
  return /^[^\s@<>,;:"()[\]\\]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(email) &&
    email.length <= 254
    ? email
    : undefined;
}

/** Un año menos un día, porque RFC 9116 recomienda que Expires quede a menos de un año */
const SECURITY_TXT_DAYS = 364;

/** /.well-known/security.txt (RFC 9116). Expires se renueva con cada publicación */
export function securityTxt(email: string, now: Date, site?: string): string {
  const expires = new Date(now.getTime() + SECURITY_TXT_DAYS * 24 * 60 * 60 * 1000);
  return [
    `Contact: mailto:${email}`,
    `Expires: ${expires.toISOString()}`,
    'Preferred-Languages: es',
    ...(site === undefined ? [] : [`Canonical: ${site}/.well-known/security.txt`]),
    '',
  ].join('\n');
}

/** Un archivo que el build agrega a la carpeta de salida */
export interface SiteFile {
  fileName: string;
  source: string;
}

export interface SiteFilesInput {
  /** VITE_APP_ENV */
  appEnv: string | undefined;
  /** SITE_URL */
  siteUrl: string | undefined;
  /** VITE_SUPPORT_EMAIL */
  supportEmail: string | undefined;
  now: Date;
  /** El commit que se construye (CF_PAGES_COMMIT_SHA o GITHUB_SHA). Sin él no se escribe version.json */
  commit?: string | undefined;
  /** La audiencia de la construcción, que decide las rutas del sitemap. Sin ella se lee de VITE_AUDIENCE */
  audience?: Audience;
}

/**
 * robots.txt siempre. sitemap.xml solo en el build indexable. security.txt solo si hay correo de soporte, con la
 * dirección canónica también solo en el build indexable. version.json solo si se sabe el commit, y lo lee
 * scripts/smoke/published-assets.ts para saber cuándo terminó de propagarse una publicación. Va en un archivo aparte y no
 * en el JavaScript, para que un commit que no toca la app no cambie las huellas. El commit es público, como el repositorio
 */
export function siteFiles({
  appEnv,
  siteUrl,
  supportEmail,
  now,
  commit,
  audience = audienceOfBuild(),
}: SiteFilesInput): SiteFile[] {
  const indexable = isIndexableBuild(appEnv, siteUrl);
  const site = indexable ? siteUrlOf(siteUrl) : undefined;
  const files: SiteFile[] = [{ fileName: 'robots.txt', source: robotsTxt(site) }];
  if (site !== undefined) {
    files.push({ fileName: 'sitemap.xml', source: sitemapXml(site, now, audience) });
  }
  const email = supportEmailOf(supportEmail);
  if (email !== undefined) {
    files.push({
      fileName: '.well-known/security.txt',
      source: securityTxt(email, now, site),
    });
  }
  if (commit !== undefined && /^[0-9a-f]{7,40}$/.test(commit)) {
    files.push({ fileName: 'version.json', source: `${JSON.stringify({ commit })}\n` });
  }
  return files;
}

/** Escapa un texto para ponerlo dentro de un atributo HTML entre comillas dobles */
export function escapeHtmlAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/**
 * La dirección pública de siempre. Solo la usa la imagen para compartir de un build de producción que no trae SITE_URL,
 * que se sirve desde la raíz. No suma canonical, og:url, twitter:title ni sitemap, y no deja indexar nada
 */
export const DEFAULT_SHARE_SITE = 'https://studiare.com.mx';

/**
 * Desde qué dirección se pide la imagen para compartir. Con SITE_URL, esa. En producción sin ella, la dirección pública
 * de siempre, porque WhatsApp, Facebook y X no siguen una ruta relativa en og:image y la vista previa saldría sin
 * imagen. En cualquier otro build, ninguna, y la imagen queda relativa
 */
export function shareSiteOf(
  appEnv: string | undefined,
  site: string | undefined,
): string | undefined {
  if (site !== undefined) return site;
  return appEnv === 'production' ? DEFAULT_SHARE_SITE : undefined;
}

/**
 * Marcadores de index.html que reemplaza applySiteMetadata (B17, 2.6). name es la marca sola (og:site_name) y title el
 * título fijo que vende (title y og:title), el que ven WhatsApp y los buscadores que no corren JavaScript
 */
export const HTML_MARKERS = {
  name: '%BRAND_NAME%',
  title: '%BRAND_TITLE%',
  description: '%BRAND_DESCRIPTION%',
  imageAlt: '%BRAND_IMAGE_ALT%',
  seo: '<!--seo-->',
} as const;

export interface SiteMetadataInput {
  /** La dirección pública ya normalizada con siteUrlOf, o undefined si el build no la trae */
  site: string | undefined;
  /** BASE_URL del build, con diagonales en los dos extremos. La imagen para compartir vive ahí */
  base: string;
  /**
   * La dirección de la imagen para compartir cuando no hay site (shareSiteOf). Solo cambia og:image y twitter:image,
   * nunca el canonical ni og:url
   */
  share?: string | undefined;
}

/**
 * Marca, título y descripción desde la marca, y con dirección pública el canonical, og:url y twitter:title más la
 * imagen para compartir con dirección completa (WhatsApp, Facebook y X no siguen rutas relativas en og:image).
 * Sin dirección, la etiqueta seo desaparece. La imagen lleva entonces la dirección de share si la hay (producción) y
 * si no queda relativa
 */
export function applySiteMetadata(html: string, { site, base, share }: SiteMetadataInput): string {
  const name = escapeHtmlAttribute(BRAND.name);
  const title = escapeHtmlAttribute(BRAND.title);
  const seo =
    site === undefined
      ? ''
      : [
          `<link rel="canonical" href="${escapeHtmlAttribute(`${site}/`)}" />`,
          `<meta property="og:url" content="${escapeHtmlAttribute(`${site}/`)}" />`,
          `<meta name="twitter:title" content="${title}" />`,
        ].join('\n    ');
  const withMarkers = html
    .replaceAll(HTML_MARKERS.name, name)
    .replaceAll(HTML_MARKERS.title, title)
    .replaceAll(HTML_MARKERS.description, escapeHtmlAttribute(BRAND.description))
    .replaceAll(HTML_MARKERS.imageAlt, escapeHtmlAttribute(BRAND.imageAlt))
    // Sin dirección se quita la línea entera del marcador, para no dejar un renglón vacío en el HTML
    .replaceAll(
      seo === '' ? new RegExp(`[ \\t]*${HTML_MARKERS.seo}\\r?\\n?`, 'g') : HTML_MARKERS.seo,
      seo,
    );
  const imageSite = site ?? share;
  return imageSite === undefined
    ? withMarkers
    : withMarkers.replaceAll(
        `content="${base}og-image.png"`,
        `content="${escapeHtmlAttribute(imageSite)}/og-image.png"`,
      );
}
