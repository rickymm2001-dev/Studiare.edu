// Lo que lee un buscador al abrir la tienda o la ficha de un curso. Funciones puras. Cada curso lleva su propia
// descripción y su propia dirección canónica (/cursos/<curso>), y la tienda la suya (/cursos), para que el mapa del
// sitio (scripts/site-files.ts) y la página digan lo mismo. Las etiquetas las pone useDocumentHead y el título de la
// pestaña lo pone la pantalla. Ningún precio va en la descripción, porque el buscador la guarda y el precio cambia. La
// regla de la descripción vive en courseMeta.ts, que comparte con la vista previa que arma Cloudflare al compartir
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import type { HeadSpec } from '@/features/blog/useDocumentHead';
import { catalogPath, coursePath } from '@/features/store/paths';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { courseMetaDescription } from './courseMeta';

export { META_DESCRIPTION_MAX, clipDescription } from './courseMeta';

const absolute = (origin: string, path: string): string => `${origin.replace(/\/+$/, '')}${path}`;

/** La cabecera de la tienda, /cursos */
export function catalogHead(origin: string): HeadSpec {
  return {
    description: courseCatalogLaneText.seo.description,
    canonical: absolute(origin, catalogPath),
    ogType: 'website',
  };
}

/** La cabecera de la ficha de un curso. La descripción es la del curso, y si no trae, una armada con sus conteos */
export function courseHead(subject: StoreSubject, origin: string): HeadSpec {
  const lessons = subject.blocks.reduce((sum, block) => sum + block.lessons.length, 0);
  return {
    description: courseMetaDescription({
      title: subject.title,
      description: subject.description,
      units: subject.blocks.length,
      lessons,
    }),
    canonical: absolute(origin, coursePath(subject.slug)),
    ogType: 'website',
  };
}
