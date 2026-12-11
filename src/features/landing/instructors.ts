// Quién da las clases, para la sección Instructores de la portada de pregrado. Son personas reales y los datos
// salen del documento de contexto de Ricardo del 2026-12-10 (PROGRESS.md). Solo nombre y materia. Sin semblanza ni
// foto hasta que cada quien las entregue, y nada de eso se inventa. Es una lista provisional en el código. El
// destino es el perfil público de la tabla instructors, que hoy nadie llena (DECISIONES.md, D-153)
export interface LandingInstructor {
  id: string;
  name: string;
  /** La materia o el área que imparte, como se lee en la tarjeta */
  area: string;
  /** Archivo dentro de public/landing y su texto alternativo. Sin foto se pintan las iniciales */
  photo?: { file: string; alt: string };
}

export const LANDING_INSTRUCTORS: readonly LandingInstructor[] = [
  { id: 'jos-millet', name: 'Jos Millet', area: 'Anatomía' },
  { id: 'noe-ceballos', name: 'Noé Ceballos', area: 'Farmacología' },
  { id: 'ricardo', name: 'Ricardo', area: 'Metodología, investigación y estadística' },
];

/** Las iniciales de un nombre, dos como mucho, para la tarjeta sin foto */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toLocaleUpperCase('es-MX');
}
