// Lo que lee Google al abrir una entrada del blog (docs/BLOG.md). Funciones puras. La dirección canónica y el JSON-LD
// de tipo Article se arman aquí, y el JSON-LD se serializa escapando lo que podría cerrar la etiqueta que lo contiene
import { BRAND } from '@/config/brand';
import type { BlogPost } from '@/data/blog/blogApi';
import { markdownPlainText } from '@/engines/markdown';
import { blogLaneText } from '@/i18n/lanes/blog';
import { shellNavText } from '@/i18n/lanes/shellNav';
import type { HeadSpec } from './useDocumentHead';

/** La dirección completa de la lista o de una entrada, con el origen de donde se abre la app */
export function blogUrl(origin: string, slug?: string): string {
  const base = `${origin.replace(/\/+$/, '')}${shellNavText.paths.blog}`;
  return slug === undefined ? base : `${base}/${encodeURIComponent(slug)}`;
}

// Los dos separadores de línea de Unicode, que en JavaScript antiguo rompían un texto entre comillas
const LINE_SEPARATOR = new RegExp(String.fromCharCode(0x2028), 'g');
const PARAGRAPH_SEPARATOR = new RegExp(String.fromCharCode(0x2029), 'g');

/**
 * El JSON de un objeto listo para ir dentro de <script type="application/ld+json">. Escapa < > & y los separadores de
 * línea de Unicode, así ningún texto de una entrada puede cerrar la etiqueta ni abrir otra. Sigue siendo JSON válido
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(LINE_SEPARATOR, '\\u2028')
    .replace(PARAGRAPH_SEPARATOR, '\\u2029');
}

export interface ArticleSeoInput {
  title: string;
  description: string;
  canonical: string;
  authorName: string;
  publishedAt: string;
  updatedAt: string;
  /** Imagen para compartir, con dirección completa */
  imageUrl: string;
}

/** Datos estructurados de tipo Article para una entrada publicada */
export function articleJsonLd(input: ArticleSeoInput): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.title.slice(0, 110),
    description: input.description,
    inLanguage: 'es-MX',
    datePublished: input.publishedAt,
    dateModified: input.updatedAt,
    author: { '@type': 'Person', name: input.authorName },
    publisher: { '@type': 'Organization', name: BRAND.name },
    mainEntityOfPage: { '@type': 'WebPage', '@id': input.canonical },
    url: input.canonical,
    image: [input.imageUrl],
  };
}

/** La ruta de una entrada, sin origen */
export const blogPostPath = (slug: string) =>
  `${shellNavText.paths.blog}/${encodeURIComponent(slug)}`;

/** La cabecera de una entrada y sus datos estructurados, que la pantalla pinta aparte */
export interface PostHead extends HeadSpec {
  jsonLd: Record<string, unknown>;
}

/** Lo que va en la cabecera de la entrada */
export function headOf(post: BlogPost, origin: string, base: string): PostHead {
  const canonical = blogUrl(origin, post.slug);
  const description = post.summary.trim() || markdownPlainText(post.bodyMd, 160);
  const title = blogLaneText.post.documentTitle(post.title);
  return {
    title,
    description,
    canonical,
    ogType: 'article',
    jsonLd: articleJsonLd({
      title: post.title,
      description,
      canonical,
      authorName: post.authorName,
      publishedAt: post.publishedAt,
      updatedAt: post.updatedAt,
      imageUrl: `${origin.replace(/\/+$/, '')}${base.startsWith('/') ? base : `/${base}`}og-image.png`,
    }),
  };
}
