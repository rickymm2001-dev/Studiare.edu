// A dónde lleva cada enlace de las respuestas de la Ayuda. Todas son pantallas que ya existen. Los textos solo nombran
// el destino (HelpTarget) y aquí se resuelve su dirección, para que un cambio de ruta no deje un enlace roto
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import type { HelpTarget } from '@/i18n/lanes/help';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { invoicesPath } from '../settings/sections';

export const HELP_PATHS: Record<HelpTarget, string> = {
  myCourses: contentLaneText.paths.myCourses,
  purchases: shellNavText.paths.purchases,
  refundsPolicy: LEGAL_REFUNDS_PATH,
  // La tarjeta Facturas vive en Configuración, en Perfil. El enlace lleva a la tarjeta
  invoices: invoicesPath(),
  devices: accessLaneText.paths.devices,
  forgotPassword: accessLaneText.paths.forgot,
  changePassword: accessLaneText.paths.changePassword,
};
