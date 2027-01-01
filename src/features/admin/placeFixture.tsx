// Solo para pruebas. Pone la pantalla de un apartado de Administración en su lugar, como lo hace el marco, para que salgan
// sus pestañas y la dirección diga cuál está abierta
import { useMemo, type ReactNode } from 'react';
import { ADMIN_PLACES } from '@/features/shared/panels/panelMap';
import { PanelPlaceContext } from '@/features/shared/panels/panelPlace';
import { visiblePlaces } from '@/features/shared/panels/panelSections';

const Nothing = () => null;

export function AdminPlace({
  id,
  visit = 1,
  children,
}: {
  /** El id del apartado en panelsNav */
  id: string;
  /** Cuántas veces se ha abierto el apartado */
  visit?: number;
  children: ReactNode;
}) {
  const value = useMemo(() => {
    const place = visiblePlaces(ADMIN_PLACES).find((item) => item.id === id);
    if (!place) throw new Error(`El apartado ${id} no está en el mapa`);
    return {
      section: { ...place, Content: Nothing },
      visit,
      hidden: false,
      keepVisited: true,
      lines: {},
    };
  }, [id, visit]);
  return <PanelPlaceContext value={value}>{children}</PanelPlaceContext>;
}
