// Activa la versión nueva de la app y recarga. Con registerType prompt la versión nueva se baja y espera a que
// el alumno decida (src/app/layout/PwaUpdatePrompt.tsx). Aquí se pide la actualización, se espera a que la
// versión nueva quede lista, se le dice que tome el control y se recarga cuando lo toma. Sin service worker,
// o si algo falla o tarda, solo se recarga, que ya es lo mejor que se puede hacer (D-146). No toca React.

/** Cuánto se espera a que el navegador busque la versión nueva, y a que la ya instalada tome el control */
export const UPDATE_WAIT_MS = 15_000;
/**
 * Cuánto se espera a que la versión nueva termine de instalarse. Son más de 400 archivos. Con 15 segundos la página
 * recargaba antes de tiempo, volvía a la versión dañada y ahí se quedaba, con la nueva ya lista y esperando (22 de
 * diciembre de 2026)
 */
export const INSTALL_WAIT_MS = 90_000;

export interface UpdateEnvironment {
  /** Lo que hace falta de navigator.serviceWorker. undefined si el navegador no lo tiene */
  serviceWorker: Pick<ServiceWorkerContainer, 'getRegistration' | 'addEventListener'> | undefined;
  reload: () => void;
  /** Para las pruebas. Sustituye a los dos tiempos de espera */
  waitMs?: number;
  /**
   * Solo recarga si una versión nueva tomó el control. Para cuando la página todavía sirve, o ya se recargó una vez y
   * otra recarga igual no arreglaría nada. No puede ciclar, porque cada recarga consume una versión nueva
   */
  onlyNewVersion?: boolean;
  /** Se pregunta justo antes de activar la versión nueva. Con false ya no se activa ni se recarga */
  stillWanted?: () => boolean;
}

export function browserEnvironment(): UpdateEnvironment {
  return {
    serviceWorker: typeof navigator === 'undefined' ? undefined : navigator.serviceWorker,
    reload: () => {
      window.location.reload();
    },
  };
}

/** El service worker nuevo en espera, o null si no aparece a tiempo */
function waitingWorker(
  registration: ServiceWorkerRegistration,
  waitMs: number,
): Promise<ServiceWorker | null> {
  if (registration.waiting) return Promise.resolve(registration.waiting);
  const installing = registration.installing;
  if (!installing) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(registration.waiting);
    }, waitMs);
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed' || installing.state === 'activated') {
        clearTimeout(timer);
        resolve(registration.waiting);
      } else if (installing.state === 'redundant') {
        clearTimeout(timer);
        resolve(null);
      }
    });
  });
}

export async function applyLatestVersion(
  env: UpdateEnvironment = browserEnvironment(),
): Promise<void> {
  const { serviceWorker, reload } = env;
  const reloadAnyway = () => {
    if (env.onlyNewVersion !== true) reload();
  };
  if (!serviceWorker) {
    reloadAnyway();
    return;
  }
  try {
    const registration = await serviceWorker.getRegistration();
    // En la primera visita el service worker se está instalando pero no sirvió esta página. Esperarlo no arregla nada
    if (!registration || (registration.active === null && !registration.waiting)) {
      reloadAnyway();
      return;
    }
    // Busca la versión nueva solo si no había una esperando. Sin red update() falla, y la que ya se bajó sirve igual
    if (!registration.waiting) {
      try {
        await Promise.race([
          registration.update(),
          new Promise((resolve) => setTimeout(resolve, env.waitMs ?? UPDATE_WAIT_MS)),
        ]);
      } catch {
        // Se sigue con la que esté instalándose, si hay
      }
    }
    const waiting = await waitingWorker(registration, env.waitMs ?? INSTALL_WAIT_MS);
    if (!waiting) {
      reloadAnyway();
      return;
    }
    if (env.stillWanted?.() === false) return;
    // Si la versión nueva no toma el control a tiempo se recarga igual, para que el aviso no se quede atorado
    let reloaded = false;
    const reloadOnce = () => {
      if (reloaded) return;
      reloaded = true;
      clearTimeout(fallback);
      reload();
    };
    const fallback = setTimeout(
      env.onlyNewVersion === true ? () => undefined : reloadOnce,
      env.waitMs ?? UPDATE_WAIT_MS,
    );
    serviceWorker.addEventListener('controllerchange', reloadOnce, { once: true });
    waiting.postMessage({ type: 'SKIP_WAITING' });
  } catch {
    reloadAnyway();
  }
}
