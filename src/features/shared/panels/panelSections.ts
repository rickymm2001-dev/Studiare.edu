// Los apartados de un panel, sus pestañas y a cuál lleva cada dirección. Cada apartado tiene su propia ruta debajo de la
// del panel, e Inicio es la del panel sin nada más. La pestaña va en la búsqueda (?tab=) y la primera va sin nada.
// Funciones puras, sin React
import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import { TAB_PARAM } from '@/i18n/lanes/panelsNav';

/** El id de Inicio, que en la dirección no lleva nada */
export const HOME_SECTION = '';

/** El recuadro blanco de un apartado o de una pestaña que no pone sus propias tarjetas */
export const SECTION_CARD = 'rounded-[1.3rem] border border-line bg-surface p-4 sm:p-5';

export interface PanelTab {
  /** Lo que va en ?tab=. No cambia, porque los enlaces guardados apuntan aquí */
  id: string;
  /** Su nombre corto, en la pestaña */
  label: string;
  /** Un pedazo del nombre corto que en el teléfono no se pinta (TabOption) */
  phoneOmits?: string;
  /** El nombre completo de la pantalla que abre. Va en la ventana del navegador, y la pantalla no lo repite */
  title: string;
  /** Una línea con lo que se hace adentro */
  hint?: string;
  /** Apagada, la pestaña no sale y su dirección lleva a la primera */
  flag?: FeatureFlag;
  /** El apartado que era antes, si no se llama igual. Su dirección trae aquí, y de él se lee cómo va */
  was?: string;
  /** Pone sus propias tarjetas, así que va sin el marco blanco */
  bare?: boolean;
  /** Junto a las pestañas van sus filtros (TabControls) y no su línea. La pista se queda para el buscador */
  quiet?: boolean;
}

/** Lo que se sabe de un apartado sin su pantalla. Lo usan el menú y el buscador (panelMap.ts) */
export interface PanelPlace {
  /** Lo que va en la dirección después de la del panel. No cambia, porque los enlaces guardados apuntan aquí */
  id: string;
  /** Como sale en el menú, y también el título de la página si no trae heading */
  title: string;
  heading?: string;
  /** El nombre propio de la pantalla que abre, si no es el del menú. Con ese título la pantalla no lo repite */
  screen?: string;
  /** Una línea con lo que se hace adentro */
  hint?: string;
  /** La pantalla ya dice cómo va, así que bajo el título no sale nada. La pista se queda para el buscador */
  quiet?: boolean;
  /** Bajo el título solo sale lo que pide atención. La pista y los conteos se quedan para el buscador y el menú */
  alertOnly?: boolean;
  icon: LucideIcon;
  /** Apagada, el apartado no sale en el menú ni se abre */
  flag?: FeatureFlag;
  /** Direcciones que cuelgan del panel y son de este apartado, como la página de un curso */
  also?: readonly string[];
  /** Pone sus propias tarjetas, así que va sin el marco blanco. Con pestañas cada una lleva el suyo */
  bare?: boolean;
  /** Si todas están apagadas, el apartado tampoco sale. Su Content las pinta con SectionTabs */
  tabs?: readonly PanelTab[];
}

export interface PanelSection extends PanelPlace {
  Content: ComponentType;
}

export interface PanelGroup {
  /** null en el que va sin nombre */
  title: string | null;
  sections: readonly PanelSection[];
}

type ReadFlag = (flag: FeatureFlag) => boolean;
const readFlag: ReadFlag = (flag) => isFeatureEnabled(flag);

/** Los apartados y las pestañas sin lo que apagan las banderas */
export function visiblePlaces<T extends PanelPlace>(
  places: readonly T[],
  enabled: ReadFlag = readFlag,
): T[] {
  const on = ({ flag }: { flag?: FeatureFlag }) => flag === undefined || enabled(flag);
  return places
    .filter(on)
    .map((place) => (place.tabs ? { ...place, tabs: place.tabs.filter(on) } : place))
    .filter((place) => place.tabs === undefined || place.tabs.length > 0);
}

/** El menú sin lo que apagan las banderas y sin grupos vacíos */
export function visibleGroups(
  groups: readonly PanelGroup[],
  enabled: ReadFlag = readFlag,
): PanelGroup[] {
  return groups
    .map((group) => ({ ...group, sections: visiblePlaces(group.sections, enabled) }))
    .filter((group) => group.sections.length > 0);
}

export const sectionPath = (base: string, id: string): string =>
  id === HOME_SECTION ? base : `${base}/${id}`;

/** Lo que sigue a la dirección del panel, sin diagonales en las orillas */
export const sectionIdOf = (base: string, pathname: string): string =>
  pathname.slice(base.length).replace(/^\/+|\/+$/g, '');

/** El apartado que se marca en el menú. El de la dirección, o el dueño de la página que cuelga de él */
export function activeSection<T extends PanelPlace>(
  sections: readonly T[],
  id: string,
): T | undefined {
  return (
    sections.find((section) => section.id === id) ??
    sections.find((section) => section.also?.some((prefix) => id.startsWith(`${prefix}/`)))
  );
}

/** La pestaña abierta de un apartado que se ve. Sin nada en la dirección es la primera */
export function activeTab(section: PanelPlace, search: string): PanelTab | undefined {
  const wanted = new URLSearchParams(search).get(TAB_PARAM);
  return section.tabs?.find((tab) => tab.id === wanted) ?? section.tabs?.[0];
}

const toSearch = (params: URLSearchParams): string => {
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
};

/** La búsqueda sin la pestaña, que solo dice algo en su apartado */
function withoutTab(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(TAB_PARAM);
  return toSearch(params);
}

/** La búsqueda con esa pestaña puesta. La primera se quita, para que el apartado tenga una sola dirección */
export function searchOfTab(section: PanelPlace, tab: string, search = ''): string {
  const params = new URLSearchParams(search);
  if (section.tabs?.[0]?.id === tab) params.delete(TAB_PARAM);
  else params.set(TAB_PARAM, tab);
  return toSearch(params);
}

/** De dónde se lee cómo va una pestaña */
export const lineKeyOf = (tab: PanelTab): string => tab.was ?? tab.id;

/** Las lecturas de cómo va cada lugar sin las de los que no lo dicen, para no pedirle al servidor lo que nadie ve */
export function withoutQuiet<T>(
  places: readonly PanelPlace[],
  readers: Readonly<Record<string, T>>,
): Readonly<Record<string, T>> {
  const quiet = new Set(
    places.flatMap((place) =>
      place.tabs
        ? place.tabs.filter((tab) => tab.quiet).map(lineKeyOf)
        : place.quiet
          ? [place.id]
          : [],
    ),
  );
  return Object.fromEntries(Object.entries(readers).filter(([id]) => !quiet.has(id)));
}

export interface PanelTo {
  pathname: string;
  search: string;
}

/**
 * A dónde va una dirección que ya no se pinta tal cual. Antes los apartados iban después de # (/admin#ventas) y así están
 * en correos y enlaces guardados, y varios son hoy una pestaña de otro. Uno apagado con su bandera lleva a Inicio, y una
 * pestaña apagada a la primera de su apartado. null es que la dirección está bien
 */
export function redirectOf(
  base: string,
  { pathname, search = '', hash = '' }: { pathname: string; search?: string; hash?: string },
  all: readonly PanelPlace[],
  visible: readonly PanelPlace[],
): PanelTo | null {
  const id = sectionIdOf(base, pathname);
  const rest = withoutTab(search);
  const home: PanelTo = { pathname: base, search: rest };
  const owner = (name: string) =>
    all.find((section) => section.tabs?.some((tab) => tab.id === name || tab.was === name));
  const known = (name: string) =>
    all.some((section) => section.id === name) || owner(name) !== undefined;

  const open = (name: string): PanelTo => {
    const own = visible.find((section) => section.id === name);
    if (own) return { pathname: sectionPath(base, name), search: rest };
    if (all.some((section) => section.id === name)) return home;
    const section = visible.find((place) => place.id === owner(name)?.id);
    if (!section) return home;
    const tab = section.tabs?.find((item) => item.id === name || item.was === name);
    return {
      pathname: sectionPath(base, section.id),
      search: searchOfTab(section, tab?.id ?? section.tabs?.[0]?.id ?? '', search),
    };
  };

  if (id === HOME_SECTION) {
    const old = hash.replace(/^#/, '');
    return old !== '' && known(old) ? open(old) : null;
  }
  const here = visible.find((section) => section.id === id);
  if (!here) return known(id) ? open(id) : null;
  // Una pestaña que no existe o que está apagada. Se queda en el apartado, en la primera
  const wanted = new URLSearchParams(search).get(TAB_PARAM);
  const first = here.tabs?.[0];
  return first && wanted !== null && !here.tabs?.some((tab) => tab.id === wanted)
    ? { pathname, search: searchOfTab(here, first.id, search) }
    : null;
}
