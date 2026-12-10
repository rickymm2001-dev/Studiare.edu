// La dirección de la página de registro anticipado de un curso próximo
import { waitlistLaneText } from '@/i18n/lanes/waitlist';

export const waitlistPath = (slug: string) =>
  `${waitlistLaneText.paths.prefix}${encodeURIComponent(slug)}`;
