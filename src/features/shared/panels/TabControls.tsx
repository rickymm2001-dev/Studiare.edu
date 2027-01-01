// Los filtros y botones de una pestaña, en el mismo renglón que las pestañas (SectionTabs). Son de la pantalla, que los pone
// aquí para no gastar otro renglón. Fuera de un panel, o en una pestaña que trae su línea, salen donde la pantalla los pone
import { use, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { TabControlsContext } from './panelPlace';

export function TabControls({ children }: { children: ReactNode }) {
  const slot = use(TabControlsContext);
  return slot ? (
    createPortal(children, slot)
  ) : (
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  );
}
