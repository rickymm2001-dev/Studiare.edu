// Direcciones de Administración que llevan a un punto dentro de un apartado. Van aparte de panelsNav, que se carga al inicio
import { panelsNav, TAB_PARAM } from '@/i18n/lanes/panelsNav';

/** La pestaña del aviso para todos en Por revisar (CourseAlertsAdminScreen) */
export const NOTICE_PATH = `${panelsNav.paths.adminAlerts}?${TAB_PARAM}=aviso`;

/** La lista de correos fallidos de Configuración. No va después de # porque ahí el marco lee qué apartado abrir */
const FAILED_EMAILS = { param: 'ver', value: 'fallidos' };
export const FAILED_EMAILS_PATH = `${panelsNav.paths.adminSettings}?${FAILED_EMAILS.param}=${FAILED_EMAILS.value}`;
export const asksForFailedEmails = (search: string) =>
  new URLSearchParams(search).get(FAILED_EMAILS.param) === FAILED_EMAILS.value;
