// Si la clase cabe con el panel a un lado del video. La clase pinta dos maquetas distintas, la de computadora con panel a
// un lado y la de teléfono con pestañas, y solo monta una de ellas, así los apuntes y las tarjetas no existen dos veces.
// Es desde lg (1024 px). Con el menú lateral abierto hace falta lo que ese menú ocupa de más frente al abatido (15 rem
// contra 4.5, sideNav.css), porque a 1024 px el video quedaba en menos de 300 px. Lo que sale de aquí es lo que
// LessonWorkspace marca con data-lesson-wide para sus clases. Sin matchMedia, como en las pruebas, vale false
import { useContext } from 'react';
import { SideNavSlotContext } from '@/app/layout/sideNavSlot';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';

/** 64 rem más los 10.5 que el menú lateral abierto le quita al contenido */
export const OPEN_NAV_QUERY = '(min-width: 74.5rem)';

export function useDesktopLayout(): boolean {
  const nav = useContext(SideNavSlotContext);
  return useMediaQuery(nav && !nav.collapsed ? OPEN_NAV_QUERY : DESKTOP_QUERY);
}
