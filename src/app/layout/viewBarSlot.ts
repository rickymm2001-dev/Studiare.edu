// La ranura de la barra del título. En computadora, con el menú lateral, el marco pinta una barra arriba del contenido
// con el nombre de la vista a la izquierda y el perfil a la derecha. Cada pantalla pone ahí su título y sus botones con
// un portal (ScreenHeader, SessionHeader, ViewBarHeader), así ninguna pantalla sabe dónde va. Sin esa barra, como en el
// teléfono, vale null y el título sigue en el contenido
import { createContext } from 'react';

export interface ViewBarSlot {
  /** Dónde va el título. null mientras la barra se monta */
  node: HTMLElement | null;
}

export const ViewBarSlotContext = createContext<ViewBarSlot | null>(null);
