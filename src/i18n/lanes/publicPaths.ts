// Las direcciones públicas del blog, del perfil de instructor y del registro anticipado. Viven aparte de sus textos
// (blog.ts, instructors.ts y waitlist.ts) porque las rutas van en el JavaScript inicial y los textos no
import { shellNavText } from './shellNav';

export const blogPaths = {
  index: shellNavText.paths.blog,
  post: `${shellNavText.paths.blog}/:slug`,
} as const;

export const waitlistPaths = {
  /** /proximamente/:slug. Pública, está en PUBLIC_LANE_PREFIXES (screens.ts) */
  prefix: '/proximamente/',
} as const;

/** La encuesta de exalumnos. Corta, porque se manda por WhatsApp. Las dos están en PUBLIC_LANE_PATHS (screens.ts) */
export const alumniPaths = {
  survey: '/resena',
  /** El recorrido del prototipo. Con la base de verdad lleva a la encuesta */
  prototype: '/resena/prototipo',
} as const;

export const instructorPaths = {
  /** /instructores no es una pantalla, la lista vive en la portada. Solo existe el perfil */
  profile: `${shellNavText.paths.instructors}/:slug`,
} as const;
