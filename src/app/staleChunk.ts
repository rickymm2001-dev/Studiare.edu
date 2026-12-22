// Cuando se publica una versión nueva, los archivos de las pantallas de la versión anterior dejan de existir en el
// servidor. Quien tenía la app abierta y entra a una pantalla que todavía no había bajado recibe un error al
// importarla. Aquí se reconoce ese error y se decide si vale la pena pasar sola a la versión nueva, una sola vez
// por ventana de tiempo, para no quedar recargando sin fin si el fallo es otro. Sin conexión el mismo error sale sin
// que haya versión nueva, así que antes de anunciarla se pregunta al navegador si hay red (isOffline). No toca React.

const KEY = 'studiare.version.recarga.v1';

/**
 * Tiempo mínimo entre dos recargas automáticas. Si vuelve a fallar antes, se muestra el error con su botón. Cuenta
 * desde que empieza la recuperación, que entre reparar y esperar la versión nueva puede tardar cerca de 40 segundos, más
 * lo que tarde la carga siguiente en una red lenta. Con un minuto alcanzaba a vencerse y recargaba sin fin
 */
export const STALE_CHUNK_RETRY_MS = 5 * 60_000;

// Chrome y Edge, Safari, Firefox, y el aviso de Vite cuando no puede precargar el CSS o el JavaScript de una pantalla
const PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Unable to preload CSS/i,
  /is not a valid JavaScript MIME type/i,
];

/** true si el error es de no haber podido bajar el archivo de una pantalla */
export function isStaleChunkError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : error !== null && typeof error === 'object' && 'message' in error
          ? String(error.message)
          : '';
  return PATTERNS.some((pattern) => pattern.test(message));
}

/**
 * true si el navegador dice que no hay conexión. Sin red, el archivo de una pantalla tampoco baja, y eso no quiere
 * decir que haya una versión nueva. Solo es true cuando el navegador lo afirma. Si no lo sabe, se sigue como siempre
 */
export function isOffline(
  nav: Pick<Navigator, 'onLine'> | null = typeof navigator === 'undefined' ? null : navigator,
): boolean {
  return nav?.onLine === false;
}

type RecoveryStorage = Pick<Storage, 'getItem' | 'setItem'>;

function sessionStore(): RecoveryStorage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

function lastAttempt(storage: RecoveryStorage): number {
  const last = Number(storage.getItem(KEY));
  return Number.isFinite(last) && last > 0 ? last : 0;
}

// true desde que esta carga de la página empezó a pasar a la versión nueva. Así la pantalla de espera no se
// convierte en la de error si React la vuelve a montar antes de que llegue la recarga
let inProgress = false;

/**
 * Dice si toca pasar sola a la versión nueva. Solo lee. Sin almacenamiento de sesión no, porque no habría forma
 * de saber que ya se intentó
 */
export function canRecoverFromStaleChunk(
  now: number = Date.now(),
  storage: RecoveryStorage | null = sessionStore(),
): boolean {
  if (inProgress) return true;
  if (!storage) return false;
  try {
    return now - lastAttempt(storage) >= STALE_CHUNK_RETRY_MS;
  } catch {
    return false;
  }
}

/** Anota el intento. Devuelve false si esta carga de la página ya lo había empezado, para no pedirlo dos veces */
export function beginStaleChunkRecovery(
  now: number = Date.now(),
  storage: RecoveryStorage | null = sessionStore(),
): boolean {
  if (inProgress) return false;
  inProgress = true;
  try {
    storage?.setItem(KEY, String(now));
  } catch {
    // Sin poder anotarlo se recarga igual, una vez. La siguiente carga ya no lo intenta porque no puede leerlo
  }
  return true;
}

/** true si esta carga de la página ya está pasando a la versión nueva */
export function isRecoveringFromStaleChunk(): boolean {
  return inProgress;
}

/** Solo para las pruebas. Olvida que esta carga ya empezó a actualizarse */
export function resetStaleChunkRecoveryForTests(): void {
  inProgress = false;
}
