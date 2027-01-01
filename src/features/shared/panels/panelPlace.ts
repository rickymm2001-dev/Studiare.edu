// El apartado que se está pintando, para que sus pestañas (SectionTabs) sepan cuáles son y cuál está abierta
import { createContext } from 'react';
import type { PanelSection } from './panelSections';
import type { PanelStatus } from './panelStatus';

export interface PanelPlaceValue {
  /** Ya sin las pestañas que apagan las banderas */
  section: PanelSection;
  /** Cuántas veces se ha abierto el apartado */
  visit: number;
  /** Está puesto pero escondido, así que la dirección es de otro */
  hidden: boolean;
  /** Las pestañas ya abiertas se quedan puestas, para no perder lo que se estaba escribiendo */
  keepVisited: boolean;
  /** Cómo va cada apartado y cada pestaña */
  lines: Readonly<Record<string, PanelStatus | null>>;
}

export const PanelPlaceContext = createContext<PanelPlaceValue | null>(null);

/** El hueco junto a las pestañas para los filtros de la que está abierta (TabControls). null si no hay */
export const TabControlsContext = createContext<HTMLElement | null>(null);
