// De la ruta a las anclas del recorrido (B15, 4.3 y 7.5 del plan de B15). El encabezado de cada pantalla
// (ScreenHeader) y cada sección del menú (BottomNav) se marcan solos a partir de la ruta, así el recorrido
// no obliga a tocar las pantallas una por una. Es lo único del recorrido que viaja en el JavaScript inicial
// junto con steps.ts, así que es chico y no importa React.
import { SCREENS, SCREEN_KEYS, type ScreenKey } from '@/app/screens';
import { contentLaneText } from '@/i18n/lanes/content';

/** El valor de data-tour en el botón Más del dock del teléfono */
export const NAV_MORE_ANCHOR = 'nav-more';
/** El valor de data-tour en el botón Más de la barra superior de computadora (D-150) */
export const NAV_TOP_MORE_ANCHOR = 'nav-more-top';

/** El valor de data-tour en el menú entero de pregrado, el lateral de computadora y la barra de abajo */
export const NAV_MENU_ANCHOR = 'nav-menu';

const KEY_BY_PATH: ReadonlyMap<string, ScreenKey> = new Map(
  SCREEN_KEYS.map((key) => [SCREENS[key].path, key]),
);

/** Las dos secciones del menú de pregrado que no son una pantalla de SCREENS: Cursos y Mis cursos */
export type PregradoScreenKey = 'catalog' | 'myCourses';
export type TourScreenKey = ScreenKey | PregradoScreenKey;
const PREGRADO_PATHS: Readonly<Record<PregradoScreenKey, string>> = {
  catalog: contentLaneText.paths.store,
  myCourses: contentLaneText.paths.myCourses,
};
const PREGRADO_KEY_BY_PATH: ReadonlyMap<string, PregradoScreenKey> = new Map(
  (Object.keys(PREGRADO_PATHS) as PregradoScreenKey[]).map((key) => [PREGRADO_PATHS[key], key]),
);

/** La ruta de una de esas dos secciones */
export const pregradoPathOf = (key: PregradoScreenKey): string => PREGRADO_PATHS[key];

const trimmed = (pathname: string): string =>
  pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

/** La clave de la pantalla que vive en esa ruta, o undefined si ninguna. Tolera la diagonal final */
export function screenKeyOfPath(pathname: string): ScreenKey | undefined {
  return KEY_BY_PATH.get(trimmed(pathname));
}

/** Como screenKeyOfPath, y además conoce Cursos y Mis cursos de pregrado */
export function tourScreenOfPath(pathname: string): TourScreenKey | undefined {
  return screenKeyOfPath(pathname) ?? PREGRADO_KEY_BY_PATH.get(trimmed(pathname));
}

/** El data-tour de una sección del menú, nav- y la clave de su pantalla, o undefined si no es una pantalla */
export function navAnchorOfPath(path: string): string | undefined {
  const key = tourScreenOfPath(path);
  return key === undefined ? undefined : `nav-${key}`;
}
