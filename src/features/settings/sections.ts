// Secciones de Configuración, una sola página (B3 del plan del cambio, comentario 5). Cada sección
// tiene su ancla en español, como las rutas (D-035). Los enlaces viejos con ?seccion= siguen
// funcionando. Los de Cuenta, Apariencia y Privacidad llevan a su sección, el de Estudio a Ajustes del
// repaso, en Repasar, donde vive ahora, y el de Pomodoro a la parte del Pomodoro de ese panel. Carga
// diaria (D-150) solo lee lo guardado en Ajustes del repaso y enlaza al panel para cambiarlo.
import { screenPath } from '@/app/screens';
import { reviewSettingsPath, type ReviewSettingsFocus } from '../review/settings/panelParam';

export const SETTINGS_SECTIONS = ['perfil', 'carga', 'apariencia', 'privacidad'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/**
 * Las pestañas de Configuración en pregrado. Carga diaria es una tarjeta de Perfil, así que su ancla abre esa pestaña. El
 * ENARM sigue con las cuatro secciones en una sola página
 */
export const SETTINGS_TABS = ['perfil', 'apariencia', 'privacidad'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** Las pestañas de antes y la sección donde quedó lo que tenían */
const LEGACY_SECTIONS: ReadonlyMap<string, SettingsSection> = new Map([
  ['account', 'perfil'],
  ['appearance', 'apariencia'],
  ['privacy', 'privacidad'],
]);

/** Pestañas de antes cuyo contenido pasó a Ajustes del repaso, con la parte del panel que abren */
const MOVED_TO_REVIEW: ReadonlyMap<string, ReviewSettingsFocus> = new Map([
  ['study', 'all'],
  ['pomodoro', 'pomodoro'],
]);

/**
 * Las tarjetas que tienen su propia ancla, con la sección donde viven. Facturas está dentro de Perfil, debajo de
 * los datos de la cuenta, y Pedir factura de Mis compras y de Ayuda llevan directo a ella
 */
export const INVOICES_ANCHOR = 'facturas';
const CARD_ANCHORS: ReadonlyMap<string, SettingsSection> = new Map([[INVOICES_ANCHOR, 'perfil']]);

const anchorOf = (hash: string): string => {
  try {
    return decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return '';
  }
};

/** Dirección de la tarjeta Facturas de Configuración */
export function invoicesPath(): string {
  return `${screenPath('settings')}#${INVOICES_ANCHOR}`;
}

/** La tarjeta que pide el ancla, o null si pide una sección o nada */
export function requestedCard(hash: string): string | null {
  const anchor = anchorOf(hash);
  return CARD_ANCHORS.has(anchor) ? anchor : null;
}

/**
 * A dónde se lleva la vista. A la tarjeta que pide el ancla si está en la página, y si no, a su sección. La tarjeta
 * Facturas no existe sin la cuenta de la nube, y entonces el alumno queda en Perfil
 */
export function scrollTarget(
  doc: { getElementById: (id: string) => Element | null },
  card: string | null,
  section: SettingsSection | null,
): Element | null {
  return (card ? doc.getElementById(card) : null) ?? (section ? doc.getElementById(section) : null);
}

/** Dirección de Configuración, con el ancla de una sección si se pide */
export function settingsPath(section?: SettingsSection): string {
  return section ? `${screenPath('settings')}#${section}` : screenPath('settings');
}

/** Adónde manda un enlace viejo con ?seccion=, o null si se queda en Configuración */
export function legacyRedirect(seccion: string | null): string | null {
  const focus = seccion === null ? undefined : MOVED_TO_REVIEW.get(seccion);
  return focus ? reviewSettingsPath(focus) : null;
}

/** La sección que pide la dirección. Manda el ancla y, sin ella, el ?seccion= de antes */
export function requestedSection(hash: string, seccion: string | null): SettingsSection | null {
  const anchor = anchorOf(hash);
  if ((SETTINGS_SECTIONS as readonly string[]).includes(anchor)) return anchor as SettingsSection;
  // El ancla de una tarjeta abre la sección donde vive
  const home = CARD_ANCHORS.get(anchor);
  if (home) return home;
  return seccion === null ? null : (LEGACY_SECTIONS.get(seccion) ?? null);
}

/** La pestaña que abre la dirección. Sin ancla, o con una que no existe, es Perfil */
export function requestedTab(hash: string, seccion: string | null): SettingsTab {
  const section = requestedSection(hash, seccion);
  return section === null || section === 'carga' ? 'perfil' : section;
}

interface SettingsLocation {
  pathname: string;
  search: string;
  hash: string;
}

/** Si un cambio de dirección deja la pestaña abierta, por ejemplo con el botón de atrás. Lo pregunta el aviso de Editar perfil */
export function leavesSettingsTab(current: SettingsLocation, next: SettingsLocation): boolean {
  const tab = ({ hash, search }: SettingsLocation) =>
    requestedTab(hash, new URLSearchParams(search).get('seccion'));
  return current.pathname !== next.pathname || tab(current) !== tab(next);
}
