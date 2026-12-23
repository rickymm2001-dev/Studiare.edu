// Los apartados de un panel y a cuál lleva cada dirección. Cada apartado tiene su propia ruta debajo de la del panel, e
// Inicio es la del panel sin nada más. Funciones puras, sin React
import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';

/** El id de Inicio, que en la dirección no lleva nada */
export const HOME_SECTION = '';

export interface PanelSection {
  /** Lo que va en la dirección después de la del panel. No cambia, porque los enlaces guardados apuntan aquí */
  id: string;
  /** Como sale en el menú, y también el título de la página si no trae heading */
  title: string;
  heading?: string;
  /** Una línea con lo que se hace adentro */
  hint?: string;
  icon: LucideIcon;
  /** Apagada, el apartado no sale en el menú ni se abre */
  flag?: FeatureFlag;
  /** Direcciones que cuelgan del panel y son de este apartado, como la página de un curso */
  also?: readonly string[];
  /** Pone sus propias tarjetas, así que va sin el marco blanco */
  bare?: boolean;
  Content: ComponentType;
}

export interface PanelGroup {
  /** null en el primero, que solo lleva Inicio */
  title: string | null;
  sections: readonly PanelSection[];
}

/** El menú sin lo que apagan las banderas y sin grupos vacíos */
export function visibleGroups(
  groups: readonly PanelGroup[],
  enabled: (flag: FeatureFlag) => boolean = (flag) => isFeatureEnabled(flag),
): PanelGroup[] {
  return groups
    .map((group) => ({
      ...group,
      sections: group.sections.filter(
        (section) => section.flag === undefined || enabled(section.flag),
      ),
    }))
    .filter((group) => group.sections.length > 0);
}

export const sectionPath = (base: string, id: string): string =>
  id === HOME_SECTION ? base : `${base}/${id}`;

/** Lo que sigue a la dirección del panel, sin diagonales en las orillas */
export const sectionIdOf = (base: string, pathname: string): string =>
  pathname.slice(base.length).replace(/^\/+|\/+$/g, '');

/** El apartado que se marca en el menú. El de la dirección, o el dueño de la página que cuelga de él */
export function activeSection(
  sections: readonly PanelSection[],
  id: string,
): PanelSection | undefined {
  return (
    sections.find((section) => section.id === id) ??
    sections.find((section) => section.also?.some((prefix) => id.startsWith(`${prefix}/`)))
  );
}

/**
 * A dónde va una dirección que ya no se pinta tal cual. Antes los apartados iban después de # (/admin#ventas) y así están
 * en correos y enlaces guardados. Uno apagado con su bandera lleva a Inicio. null es que la dirección está bien
 */
export function redirectOf(
  base: string,
  pathname: string,
  hash: string,
  all: readonly PanelSection[],
  visible: readonly PanelSection[],
): string | null {
  const id = sectionIdOf(base, pathname);
  const open = (wanted: string) =>
    visible.some((section) => section.id === wanted) ? sectionPath(base, wanted) : base;
  if (id === HOME_SECTION) {
    const old = hash.replace(/^#/, '');
    return old !== '' && all.some((section) => section.id === old) ? open(old) : null;
  }
  const known = all.some((section) => section.id === id);
  return known && open(id) === base ? base : null;
}
