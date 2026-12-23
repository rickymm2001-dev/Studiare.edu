// Dice si una tarjeta vive dentro de un panel de un tablero (Administración o Panel del instructor). Ahí el marco y el
// título ya los pone el panel, así que la tarjeta va sin borde, separada de la anterior solo por una línea, y su título
// baja un nivel. Fuera de un tablero vale null y todo se ve como siempre
import { createContext, useContext } from 'react';

export interface CardNesting {
  /** El título del panel abierto. Quien lleve ese mismo título no lo repite */
  title: string;
  /** Cuántas veces se ha abierto el panel. Sirve para volver a leer una lista al regresar, sin perder lo tecleado */
  visit: number;
  /** El panel es una página entera y su título es el h1, así que las tarjetas de adentro llevan h2 y no h3 */
  page?: boolean;
}

export const CardNestingContext = createContext<CardNesting | null>(null);

export const useCardNesting = () => useContext(CardNestingContext);
