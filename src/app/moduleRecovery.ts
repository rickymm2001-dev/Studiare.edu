// Qué hacer cuando un archivo de la app no baja. Hay dos casos.
//   - Una pantalla entera no abre (src/app/layout/RouteFallbacks.tsx). La página ya no sirve, así que se repara lo
//     dañado, se activa la versión nueva si la hay y se recarga de todos modos (recoverNow)
//   - Falla un import() suelto, que Vite avisa con vite:preloadError. La página puede seguir sirviendo, así que se repara
//     lo dañado y solo se recarga si hay una versión nueva a la cual pasar (installModuleRecovery)
// No toca React.
import { applyLatestVersion, browserEnvironment } from './applyLatestVersion';
import { repairDamagedAssets } from './repairAssets';
import {
  beginStaleChunkRecovery,
  canRecoverFromStaleChunk,
  isOffline,
  isRecoveringFromStaleChunk,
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

let running = false;

async function recoverInBackground(error: unknown): Promise<void> {
  if (running || isOffline()) return;
  running = true;
  try {
    await new Promise((resolve) => setTimeout(resolve, SCREEN_FIRST_MS));
    if (isRecoveringFromStaleChunk()) return;
    await repairDamagedAssets(error);
    if (!canRecoverFromStaleChunk()) return;
    await activateNewVersionOnly(() => !isRecoveringFromStaleChunk() && !isTyping());
  } finally {
    running = false;
  }
}

/** Escucha los import() que fallan en cualquier parte de la app. El error sigue su camino como siempre */
export function installModuleRecovery(): void {
  window.addEventListener('vite:preloadError', (event) => {
    const error: unknown = event.payload;
    // Los bloqueadores de anuncios cortan el archivo de Sentry a propósito. No es un archivo dañado
    if (error instanceof Error && error.message.includes('/assets/sentry-')) return;
    void recoverInBackground(error);
  });
}
