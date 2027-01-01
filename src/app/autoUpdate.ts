// La versión nueva de la app, y la configuración nueva del servidor, se aplican solas cuando no interrumpen a nadie. Antes
// la versión nueva esperaba a que la persona tocara Actualizar en un aviso, y recargar la página no bastaba, así que
// quien no veía el aviso seguía en la versión anterior (1 de enero de 2027).
//   - Al abrir o recargar, si ya había una esperando, entra de una vez (updateNotice.ts llama a applyOnOpen)
//   - Con la página abierta, entra si la persona todavía no la ha usado o si la pestaña quedó oculta, y siempre que no
//     haya nada a medias (interruptions.ts). Si no se puede, sale el aviso con su botón y se sigue intentando al ocultarse
//   - Activar una versión la activa para todas las pestañas. Por eso antes se les pregunta a las demás, y si alguna tiene
//     algo a medias no se activa. Ninguna pestaña se recarga porque otra activó la versión. Cada una decide con las mismas
//     reglas
//   - Nunca hay un ciclo de recargas. Cada pestaña anota de qué versión ya salió sola, y de una misma versión sale sola una
//     sola vez por cada razón. Si no se puede anotar, no se recarga sola
// Sin red no hace nada. Se baja aparte, nunca en el JavaScript inicial. No toca React.
import { applyLatestVersion } from './applyLatestVersion';
import { hasWorkInProgress, isPaymentReturn } from './interruptions';
import { countAsReopened, pageTouched } from './pageUse';
import { isOffline, isRecoveringFromStaleChunk } from './staleChunk';
import { useUpdateNotice, type UpdateReason } from './updateNotice';

/** De qué versiones ya salió sola esta pestaña, y por qué razón */
export const AUTO_RELOADS_KEY = 'studiare.version.automatica.v1';
/** Cuánto lleva oculta la pestaña antes de recargarla. Quien va a copiar algo y regresa no la encuentra recargando */
export const HIDDEN_WAIT_MS = 10_000;
/** Cada cuánto se vuelve a intentar en una pestaña oculta que tenía algo a medias, como una clase que se sigue oyendo */
export const HIDDEN_RETRY_MS = 60_000;
/** Volver después de este rato cuenta como abrir de nuevo, que es como se usa la app instalada en el teléfono */
export const REOPEN_AFTER_MS = 10 * 60_000;
/** Cada cuánto busca versión nueva una página que sigue abierta. Si no la hay, la respuesta pesa menos de 1 KB */
export const CHECK_EVERY_MS = 30 * 60_000;
/** Lo mínimo entre dos búsquedas al volver a primer plano */
export const CHECK_GAP_MS = 5 * 60_000;
/**
 * Una pestaña oculta desde hace este rato ya no detiene a las demás, aunque se haya quedado en una clase. Ella sola sigue sin
 * recargarse. Sin esto, una clase olvidada dejaría a todas en la versión anterior
 */
export const ABANDONED_AFTER_MS = 2 * 60 * 60_000;
/** Lo que se espera a que otra pestaña diga que tiene algo a medias. Contestan de inmediato */
export const OTHER_TABS_WAIT_MS = 250;
/** Lo que se espera a que la versión nueva tome el control. Si tarda más, sale el aviso */
export const CONTROL_WAIT_MS = 10_000;

const CHANNEL = 'studiare.version';

type Message = { ask: string } | { busy: string };

export interface AutoUpdateEnvironment {
  /** undefined si el navegador no lo tiene */
  serviceWorker:
    Pick<ServiceWorkerContainer, 'controller' | 'getRegistration' | 'addEventListener'> | undefined;
  reload: () => void;
  /** La versión que corre en esta pestaña */
  buildId: string;
  /** sessionStorage, o null si está bloqueado */
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** Por donde se hablan las pestañas. null si el navegador no lo tiene, y entonces cada una se cuida sola */
  channel: Pick<
    BroadcastChannel,
    'postMessage' | 'addEventListener' | 'removeEventListener'
  > | null;
}

function browserEnvironment(): AutoUpdateEnvironment {
  const buildId: unknown = import.meta.env.VITE_BUILD_ID;
  let storage: Storage | null = null;
  try {
    storage = window.sessionStorage;
  } catch {
    // Almacenamiento bloqueado. Sin dónde anotar no se recarga sola
  }
  return {
    serviceWorker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
    reload: () => {
      window.location.reload();
    },
    buildId: typeof buildId === 'string' ? buildId : '',
    storage,
    channel: 'BroadcastChannel' in window ? new BroadcastChannel(CHANNEL) : null,
  };
}

export interface AutoUpdate {
  applyOnOpen: () => Promise<boolean>;
  request: (reason: UpdateReason) => Promise<boolean>;
  watch: () => void;
}

export function createAutoUpdate(env: AutoUpdateEnvironment): AutoUpdate {
  const { serviceWorker, channel } = env;
  const pending = new Set<UpdateReason>();
  /** Otra versión ya contesta por esta página, que sigue siendo la anterior */
  let replaced = false;
  let controlled = Boolean(serviceWorker?.controller);
  /** Desde cuándo está oculta. Una pestaña que se abrió en segundo plano nadie la está viendo */
  let hiddenSince = document.hidden ? Number.NEGATIVE_INFINITY : null;
  let lastCheck = Date.now();
  let running: Promise<boolean> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watching = false;

  // La guarda contra los ciclos
  const reloadedFor = () => (env.storage?.getItem(AUTO_RELOADS_KEY) ?? '').split(' ');
  const markOf = (reason: UpdateReason) => `${reason}:${env.buildId}`;
  const mayReload = (reason: UpdateReason) =>
    env.storage !== null && !reloadedFor().includes(markOf(reason));
  const noteReload = (reason: UpdateReason) => {
    env.storage?.setItem(AUTO_RELOADS_KEY, [...reloadedFor(), markOf(reason)].join(' ').trim());
    return !mayReload(reason);
  };

  /** true si recargar ahora no le quita nada a la persona. Al abrir no hay nada empezado, y la pantalla no importa */
  const isFree = (opening: boolean): boolean => {
    if (isOffline() || isRecoveringFromStaleChunk()) return false;
    const away = hiddenSince !== null && Date.now() - hiddenSince >= HIDDEN_WAIT_MS;
    if (!pageTouched() && opening) return !isPaymentReturn();
    return (!pageTouched() || away) && !hasWorkInProgress();
  };

  const isOtherTabBusy = (): Promise<boolean> => {
    if (!channel) return Promise.resolve(false);
    const ask = crypto.randomUUID();
    return new Promise((resolve) => {
      const finish = (busy: boolean) => {
        clearTimeout(limit);
        channel.removeEventListener('message', onAnswer);
        resolve(busy);
      };
      const onAnswer = (event: Event) => {
        const message = (event as MessageEvent<Message>).data;
        if ('busy' in message && message.busy === ask) finish(true);
      };
      const limit = setTimeout(() => {
        finish(false);
      }, OTHER_TABS_WAIT_MS);
      channel.addEventListener('message', onAnswer);
      channel.postMessage({ ask } satisfies Message);
    });
  };

  /** Le dice a la versión que espera que tome el control. true cuando lo tomó */
  const activate = (stillWanted: () => boolean): Promise<boolean> =>
    new Promise((resolve) => {
      setTimeout(() => {
        resolve(false);
      }, CONTROL_WAIT_MS);
      void applyLatestVersion({
        serviceWorker,
        onlyNewVersion: true,
        stillWanted: () => {
          const wanted = stillWanted();
          if (!wanted) resolve(false);
          return wanted;
        },
        reload: () => {
          resolve(true);
        },
      });
    });

  const attempt = async (opening: boolean): Promise<boolean> => {
    const may = (reason: UpdateReason) => isFree(opening) && mayReload(reason);
    const takeControl = async () => {
      const registration = await serviceWorker?.getRegistration();
      return (
        Boolean(registration?.waiting) &&
        !(await isOtherTabBusy()) &&
        (await activate(() => may('version')))
      );
    };
    const newVersion =
      pending.has('version') && may('version') && (replaced || (await takeControl()));
    // La configuración nueva se aplica con solo recargar, haya o no versión nueva
    if (!newVersion && !pending.has('config')) return false;
    const reason = newVersion ? 'version' : 'config';
    // Mientras tanto la persona pudo empezar a usar la página
    if (!may(reason) || !noteReload(reason)) return false;
    env.reload();
    return true;
  };

  /** Un intento a la vez */
  const run = (opening: boolean): Promise<boolean> => {
    running ??= attempt(opening)
      .catch(() => false)
      .finally(() => {
        running = null;
      });
    return running;
  };

  const retryWhileHidden = (wait: number): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // El teléfono congela los relojes de lo oculto. Si este sonó al volver, ya no toca
      if (!document.hidden || pending.size === 0) return;
      void run(false).then((applied) => {
        if (!applied) retryWhileHidden(HIDDEN_RETRY_MS);
      });
    }, wait);
  };

  const request = async (reason: UpdateReason): Promise<boolean> => {
    pending.add(reason);
    // Si ya había un intento en curso, pudo empezar sin saber de esto
    const applied = (await running) ?? false;
    if (applied || (await run(false))) return true;
    useUpdateNotice.setState({ [reason]: true });
    if (document.hidden) retryWhileHidden(HIDDEN_WAIT_MS);
    return false;
  };

  const check = (gap: number): void => {
    if (document.hidden || isOffline() || replaced || Date.now() - lastCheck < gap) return;
    lastCheck = Date.now();
    void serviceWorker
      ?.getRegistration()
      .then((registration) => registration?.update())
      .catch(() => undefined);
  };

  channel?.addEventListener('message', (event) => {
    const message = (event as MessageEvent<Message>).data;
    const abandoned = hiddenSince !== null && Date.now() - hiddenSince >= ABANDONED_AFTER_MS;
    if ('ask' in message && !abandoned && hasWorkInProgress()) {
      channel.postMessage({ busy: message.ask } satisfies Message);
    }
  });

  serviceWorker?.addEventListener('controllerchange', () => {
    // El service worker de la primera visita toma la página que ya estaba abierta. Ahí no hay versión anterior
    if (!controlled) {
      controlled = true;
      return;
    }
    replaced = true;
    useUpdateNotice.setState({ replaced: true });
    void request('version');
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenSince = Date.now();
      if (pending.size > 0) retryWhileHidden(HIDDEN_WAIT_MS);
      return;
    }
    clearTimeout(timer);
    const away = hiddenSince === null ? 0 : Date.now() - hiddenSince;
    hiddenSince = null;
    if (away >= REOPEN_AFTER_MS) {
      countAsReopened();
      if (pending.size > 0) void run(false);
    }
    if (watching) check(CHECK_GAP_MS);
  });

  return {
    applyOnOpen: () => {
      pending.add('version');
      return run(true);
    },
    request,
    watch: () => {
      if (watching) return;
      watching = true;
      setInterval(() => {
        check(CHECK_GAP_MS);
      }, CHECK_EVERY_MS);
    },
  };
}

let shared: AutoUpdate | undefined;
const updates = (): AutoUpdate => (shared ??= createAutoUpdate(browserEnvironment()));

export const applyOnOpen = (): Promise<boolean> => updates().applyOnOpen();
export const requestUpdate = (reason: UpdateReason): Promise<boolean> => updates().request(reason);
export const watchForUpdates = (): void => {
  updates().watch();
};
