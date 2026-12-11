// Dirección del perfil público de un instructor. La plantilla vive en el carril de instructores
import { shellNavText } from '@/i18n/lanes/shellNav';

export const instructorPath = (slug: string) =>
  `${shellNavText.paths.instructors}/${encodeURIComponent(slug)}`;

/** El id de la sección «Quiénes somos» en la portada. La barra pública baja a él */
export const TEAM_SECTION_ID = 'quienes-somos';
