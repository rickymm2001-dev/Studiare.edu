// Nombrar a un instructor o a un promotor desde otro panel. El botón lleva a Personas con lo que se quiere hacer en el
// estado de la navegación, que se borra solo al ir a otro lado, y la tarjeta de la persona abre ya en esa parte
export type Naming = 'instructor' | 'promoter';

export interface NamingState {
  naming: Naming;
}

export const namingState = (naming: Naming): NamingState => ({ naming });

/** Lo que se quiere nombrar, si se llegó por uno de esos botones */
export function namingOf(state: unknown): Naming | null {
  if (typeof state !== 'object' || state === null || !('naming' in state)) return null;
  return state.naming === 'instructor' || state.naming === 'promoter' ? state.naming : null;
}
