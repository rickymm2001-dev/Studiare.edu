// Dirección del perfil público de un instructor. La plantilla vive en el carril de instructores
import { shellNavText } from '@/i18n/lanes/shellNav';

export const instructorPath = (slug: string) =>
  `${shellNavText.paths.instructors}/${encodeURIComponent(slug)}`;
