// Lo que lee un buscador al abrir la tienda o la ficha de un curso. Funciones puras. Cada curso lleva su propia
// descripción y su propia dirección canónica (/cursos/<curso>), y la tienda la suya (/cursos), para que el mapa del
// sitio (scripts/site-files.ts) y la página digan lo mismo. Las etiquetas las pone useDocumentHead y el título de la
// pestaña lo pone la pantalla. Ningún precio va en la descripción, porque el buscador la guarda y el precio cambia
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import type { HeadSpec } from '@/features/blog/useDocumentHead';
import { catalogPath, coursePath } from '@/features/store/paths';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';

/** Lo que un buscador muestra de una descripción antes de cortarla */
export const META_DESCRIPTION_MAX = 160;

/** Una sola línea, sin espacios repetidos, cortada en una palabra con puntos suspensivos si no cabe */
export function clipDescription(value: string, max = META_DESCRIPTION_MAX): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut).replace(/[\s.,;:]+$/, '')}…`;
}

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
  const own = subject.description.trim();
  return {
    description: clipDescription(
      own ||
        courseDetailLaneText.seo.description(
          subject.title,
          courseCatalogLaneText.card.units(subject.blocks.length),
          courseCatalogLaneText.card.lessons(lessons),
        ),
    ),
    canonical: absolute(origin, coursePath(subject.slug)),
    ogType: 'website',
  };
}
