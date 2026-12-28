// El título y la descripción de un curso fuera de la app, lo que leen un buscador y la vista previa de un enlace
// compartido por WhatsApp, Facebook o X. Una sola regla para la ficha en el navegador (courseSeo.ts) y para la función
// de Cloudflare Pages que pone esas etiquetas en el HTML antes de servirlo (functions/cursos/[subjectSlug].ts). Ningún
// precio va en la descripción, porque el buscador y WhatsApp la guardan y el precio cambia.
//
// La función se empaqueta aparte del build de Vite, sin el alias @/ y sin import.meta.env. Por eso este archivo solo
// importa con rutas relativas archivos que tampoco usan el alias (lo cuida functions/_lib/courseLinkPreview.test.ts)
import { BRAND } from '../../../config/brand.ts';
import { courseCatalogLaneText } from '../../../i18n/lanes/courseCatalog.ts';
import { courseDetailLaneText } from '../../../i18n/lanes/courseDetail.ts';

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

export interface CourseMetaInput {
  title: string;
  /** La descripción propia del curso. Vacía si no trae */
  description: string;
  /** Unidades publicadas del curso */
  units: number;
  /** Clases publicadas de esas unidades */
  lessons: number;
}

/** La descripción del curso, y si no trae, una armada con sus conteos. Recortada y sin precio */
export function courseMetaDescription({
  title,
  description,
  units,
  lessons,
}: CourseMetaInput): string {
  const own = description.trim();
  return clipDescription(
    own ||
      courseDetailLaneText.seo.description(
        title,
        courseCatalogLaneText.card.units(units),
        courseCatalogLaneText.card.lessons(lessons),
      ),
  );
}

/** El título de la ficha de un curso. El mismo que pone la pestaña (t.app.documentTitle, lo cuida la prueba) */
export function courseMetaTitle(title: string): string {
  return `${title} · ${BRAND.name}`;
}
