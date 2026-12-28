// Qué hacer cuando un archivo de la app no baja. Hay dos casos.
//   - Una pantalla entera no abre (src/app/layout/RouteFallbacks.tsx). La página ya no sirve, así que se repara lo
//     dañado, se activa la versión nueva si la hay y se recarga de todos modos (recoverNow)
//   - Falla un import() suelto, que Vite avisa con vite:preloadError, o un import() que nadie atendió. La página puede
//     seguir sirviendo, así que se repara lo dañado y solo se recarga si hay una versión nueva a la cual pasar
//     (installModuleRecovery). Primero se busca en el service worker, que respeta el aviso de versión nueva. Si ahí no
//     hay, se pregunta al servidor (serverVersion.ts), porque sin service worker, o cuando otra pestaña ya aceptó la
//     versión nueva, el archivo viejo ya no existe y solo una recarga lo arregla. Una sola recarga por ventana de tiempo,
//     anotada en sessionStorage (staleChunk.ts), así que no puede quedar recargando
// No toca React.
import { applyLatestVersion, browserEnvironment } from './applyLatestVersion';
import { repairDamagedAssets } from './repairAssets';
import { serverHasNewerVersion } from './serverVersion';
import {
  beginStaleChunkRecovery,
  canRecoverFromStaleChunk,
  isOffline,
  isRecoveringFromStaleChunk,
  isStaleChunkError,
} from './staleChunk';

/** Lo que se espera a que la pantalla de error tome el caso, porque ella también recarga sin versión nueva */
export const SCREEN_FIRST_MS = 1_000;

/** Repara, activa la versión nueva si hay o está por haber, y recarga. Termina siempre en una recarga */
export async function recoverNow(error: unknown): Promise<void> {
  await repairDamagedAssets(error);
  await applyLatestVersion();
}

/** Pasa a la versión nueva cuando termine de instalarse. Si no hay ninguna no hace nada */
export function activateNewVersionOnly(stillWanted: () => boolean): Promise<void> {
  const env = browserEnvironment();
  return applyLatestVersion({
    ...env,
    onlyNewVersion: true,
    stillWanted,
    // El candado se pone justo al recargar. Si la versión nueva no tomó el control, una pantalla que falle después
    // todavía puede recuperarse
    reload: () => {
      beginStaleChunkRecovery();
      env.reload();
    },
  });
}

/** true si el foco está en un campo de texto. Una recarga en ese momento borraría lo que se escribe */
function isTyping(): boolean {
  const element = document.activeElement;
  return (
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement &&
      !['checkbox', 'radio', 'button', 'submit', 'range'].includes(element.type)) ||
    (element instanceof HTMLElement && element.closest('[contenteditable="true"]') !== null)
  );
}

/**
 * Recarga una sola vez si el servidor ya publica otra versión. Es el caso sin service worker, y el de una pestaña que
 * sigue con la versión anterior cuando otra ya aceptó la nueva. Nada que esperar ahí, el archivo viejo ya no existe
 */
async function reloadIfServerIsNewer(): Promise<void> {
  if ((await serverHasNewerVersion()) !== true) return;
  // Mientras se preguntaba pudo empezar otra recuperación, o el alumno pudo ponerse a escribir
  if (isRecoveringFromStaleChunk() || isTyping() || !canRecoverFromStaleChunk()) return;
  if (beginStaleChunkRecovery()) browserEnvironment().reload();
}

let running = false;

async function recoverInBackground(error: unknown): Promise<void> {
  if (running || isOffline()) return;
  running = true;
  try {
    await new Promise((resolve) => setTimeout(resolve, SCREEN_FIRST_MS));
    if (isRecoveringFromStaleChunk()) return;
    await repairDamagedAssets(error);
    if (!canRecoverFromStaleChunk()) return;
    // stillWanted solo se pregunta cuando el service worker sí tiene una versión nueva esperando
    const serviceWorker = { hadNewVersion: false };
    await activateNewVersionOnly(() => {
      serviceWorker.hadNewVersion = true;
      return !isRecoveringFromStaleChunk() && !isTyping();
    });
    // La versión nueva del service worker ya está recargando la página, o se dejó para no borrar lo que se escribe
    if (serviceWorker.hadNewVersion || isRecoveringFromStaleChunk() || isTyping()) return;
    await reloadIfServerIsNewer();
  } finally {
    running = false;
  }
}

/** Los bloqueadores de anuncios cortan el archivo de Sentry a propósito. No es un archivo dañado */
function isBlockedSentry(error: unknown): boolean {
  return error instanceof Error && error.message.includes('/assets/sentry-');
}

/**
 * Escucha los import() que fallan en cualquier parte de la app. Vite avisa con vite:preloadError los que pasan por su
 * precarga, y un import() que nadie atiende llega como unhandledrejection. Si llegan los dos por el mismo archivo, la
 * recuperación ya en curso atiende el segundo. El error sigue su camino como siempre
 */
export function installModuleRecovery(): void {
  window.addEventListener('vite:preloadError', (event) => {
    const error: unknown = event.payload;
    if (isBlockedSentry(error)) return;
    void recoverInBackground(error);
  });
  window.addEventListener('unhandledrejection', (event) => {
    const error: unknown = event.reason;
    if (!isStaleChunkError(error) || isBlockedSentry(error)) return;
    void recoverInBackground(error);
  });
}
