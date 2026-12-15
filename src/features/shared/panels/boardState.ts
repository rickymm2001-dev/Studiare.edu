// Qué panel de un tablero está abierto. Manda la dirección (/admin#ventas), así un enlace lleva a un panel y se puede
// guardar. Solo se abre uno a la vez. Funciones puras, sin React
export interface BoardState {
  open: string | null;
  /** Cuántas veces se ha abierto cada panel. Sin entrada es que todavía no se abre y no se ha bajado */
  visits: Readonly<Record<string, number>>;
}

export function openPanel(state: BoardState, next: string | null): BoardState {
  if (next === null || next === state.open)
    return next === state.open ? state : { ...state, open: null };
  return { open: next, visits: { ...state.visits, [next]: (state.visits[next] ?? 0) + 1 } };
}

/**
 * Lo que pide la dirección. null es ninguno y undefined es que no habla de un panel, como el ancla de Saltar al
 * contenido, y entonces todo se queda como estaba
 */
export function panelFromHash(hash: string, ids: readonly string[]): string | null | undefined {
  const id = hash.replace(/^#/, '');
  if (id === '') return null;
  return ids.includes(id) ? id : undefined;
}

export function initialBoard(
  hash: string,
  ids: readonly string[],
  defaultOpen: string | null,
): BoardState {
  return openPanel({ open: null, visits: {} }, panelFromHash(hash, ids) ?? defaultOpen);
}

/** Al cerrar un cajón la dirección regresa a su panel, y ahí nadie pidió que la pantalla se moviera */
export const QUIET_STATE = { quietPanel: true } as const;

export const isQuiet = (state: unknown): boolean =>
  typeof state === 'object' && state !== null && 'quietPanel' in state;
