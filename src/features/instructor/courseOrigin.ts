// De qué panel se llegó a la página de un curso, y en qué parte de él. Viaja en el state de la navegación para que Volver y
// borrar el curso regresen ahí, porque un admin que también da clases entra desde los dos. Sin state, como en un enlace
// guardado, manda el rol, igual que antes
export type CourseOrigin = 'instructor' | 'admin';

interface CourseOriginState {
  from: CourseOrigin;
  /** La búsqueda de donde se vino, como el lugar en la cola Por aprobar */
  search?: string;
}

export const fromInstructor: CourseOriginState = { from: 'instructor' };
export const fromAdmin: CourseOriginState = { from: 'admin' };

/** El origen que trae la navegación, o null si no trae uno que se entienda */
export function courseOriginOf(state: unknown): CourseOrigin | null {
  if (typeof state !== 'object' || state === null || !('from' in state)) return null;
  const { from } = state;
  return from === 'instructor' || from === 'admin' ? from : null;
}

/** La búsqueda con la que se regresa. Vacía si no trae una que se entienda */
export function courseOriginSearch(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('search' in state)) return '';
  const { search } = state;
  return typeof search === 'string' && search.startsWith('?') ? search : '';
}

/**
 * A qué panel regresa quien tiene ese rol y llegó con ese state. Solo un admin puede volver al panel de administración, y
 * si llegó desde el del instructor regresa ahí
 */
export function courseOriginFor(admin: boolean, state: unknown): CourseOrigin {
  if (!admin) return 'instructor';
  return courseOriginOf(state) ?? 'admin';
}
