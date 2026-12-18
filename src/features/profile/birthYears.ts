// Los años de nacimiento que ofrece el formulario de la cuenta. La lista sale del año en curso y nunca pasa de lo
// que aceptan el esquema de la cuenta (AccountSchema) y la base (birth_year entre 1940 y 2010). Con un tope fijo en
// el código, cada generación nueva de alumnos se quedaba sin su año

/** El año más reciente que acepta el servidor */
export const BIRTH_YEAR_MAX = 2010;
/** El año más antiguo que se ofrece */
export const BIRTH_YEAR_FIRST = 1960;

/** Del año más reciente al más antiguo */
export function birthYearOptions(now: Date = new Date()): number[] {
  const last = Math.min(now.getFullYear(), BIRTH_YEAR_MAX);
  if (last < BIRTH_YEAR_FIRST) return [];
  return Array.from({ length: last - BIRTH_YEAR_FIRST + 1 }, (_, index) => last - index);
}
