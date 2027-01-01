/** La zona horaria del navegador de las pruebas, la misma de playwright.config.ts */
const TIME_ZONE = 'America/Merida';

/**
 * El año que ve la alumna. No sirve el reloj de quien corre las pruebas, porque el servidor va en otra zona horaria y la
 * noche del 31 de diciembre ya está en el año siguiente
 */
export const localYear = (now = new Date()): number =>
  Number(new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: TIME_ZONE }).format(now));
