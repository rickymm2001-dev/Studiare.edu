// Los ids de las secciones de la portada y los enlaces de la barra y del pie, en un solo lugar. Los ids son los de la
// maqueta aprobada y son parte de la dirección (/#materias), así que no se cambian sin avisar
import { landingLaneText } from '@/i18n/lanes/landing';
import { blogPaths } from '@/i18n/lanes/publicPaths';

const nav = landingLaneText.pregrado.nav;

export const SECTION_IDS = {
  hero: 'inicio',
  tour: 'producto',
  subjects: 'materias',
  tools: 'funciones',
  anywhere: 'donde-quieras',
  stats: 'cifras',
  invite: 'invita',
  plans: 'planes',
  faq: 'preguntas',
  final: 'cierre',
} as const;

/** Un enlace de la portada. Con to sale a otra página y sin él baja a la sección de ese id */
export interface PortadaLink {
  id: string;
  label: string;
  to?: string;
}

export interface PortadaFlags {
  plans: boolean;
  invite: boolean;
  blog: boolean;
}

/** Los enlaces de la barra, en el orden de la página */
export function barLinks({ plans, blog }: PortadaFlags): PortadaLink[] {
  return [
    { id: SECTION_IDS.tour, label: nav.tour },
    { id: SECTION_IDS.subjects, label: nav.subjects },
    { id: SECTION_IDS.tools, label: nav.tools },
    ...(plans ? [{ id: SECTION_IDS.plans, label: nav.plans }] : []),
    { id: SECTION_IDS.faq, label: nav.faq },
    ...(blog ? [{ id: 'blog', label: nav.blog, to: blogPaths.index }] : []),
  ];
}

/** Los del pie. Los de la barra y además Invita y gana, que ahí no cabe */
export function footerLinks(flags: PortadaFlags): PortadaLink[] {
  const links = barLinks(flags);
  if (!flags.invite) return links;
  const faq = links.findIndex((link) => link.id === SECTION_IDS.faq);
  return [
    ...links.slice(0, faq),
    { id: SECTION_IDS.invite, label: nav.invite },
    ...links.slice(faq),
  ];
}
