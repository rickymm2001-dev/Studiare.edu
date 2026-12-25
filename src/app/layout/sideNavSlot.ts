// La ranura del menú lateral. El marco de la app pinta el menú y deja adentro un lugar para que el panel abierto
// (Administración o el del instructor) ponga sus apartados, así solo hay un menú a la izquierda. PanelFrame lo llena con
// un portal. Sin menú lateral vale null y el panel pinta el suyo
import { createContext } from 'react';

export interface SideNavSlot {
  /** Dónde van los apartados. null mientras el menú se monta */
  node: HTMLElement | null;
  /** El menú está abatido, solo con iconos */
  collapsed: boolean;
}

export const SideNavSlotContext = createContext<SideNavSlot | null>(null);
