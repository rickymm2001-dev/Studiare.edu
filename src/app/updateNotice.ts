// Qué avisos de actualización se ven, con su botón. Solo salen cuando la versión o la configuración nueva no se pudo
// aplicar sola (autoUpdate.ts), así que quien abre la página y la recibe sola nunca los ve. Y los caminos hacia ese
// módulo, que se baja aparte para no pesar en el JavaScript inicial.
import { create } from 'zustand';

/** Lo que espera a aplicarse. Una versión nueva de la app, o una configuración nueva del servidor */
export type UpdateReason = 'version' | 'config';

export const useUpdateNotice = create<
  Record<UpdateReason, boolean> & {
    /** Otra pestaña ya activó la versión nueva y esta sigue con la anterior. Basta con recargar */
    replaced: boolean;
  }
>()(() => ({ version: false, config: false, replaced: false }));

const load = () => import('./autoUpdate');

/**
 * Pide aplicar lo nuevo cuando no interrumpa a nadie. Si no se puede ahora sale el aviso, y se sigue intentando cuando la
 * pestaña quede oculta
 */
export function requestUpdate(reason: UpdateReason): void {
  void load()
    .then((updates) => updates.requestUpdate(reason))
    .catch(() => {
      useUpdateNotice.setState({ [reason]: true });
    });
}

/** Con el service worker ya registrado, busca versiones nuevas de vez en cuando y atiende a las otras pestañas */
export function watchForUpdates(): void {
  void load()
    .then((updates) => {
      updates.watchForUpdates();
    })
    .catch(() => undefined);
}

/**
 * Al abrir o recargar la página. Si una versión nueva ya se había bajado y esperaba, entra de una vez, antes de que la
 * persona empiece a usar la anterior. Recargar por su cuenta no basta, porque el service worker anterior sigue sirviendo
 * la versión anterior mientras no se le diga a la nueva que tome el control
 */
export function applyWaitingVersionOnOpen(
  serviceWorker: Pick<ServiceWorkerContainer, 'getRegistration'> | null = 'serviceWorker' in
  navigator
    ? navigator.serviceWorker
    : null,
): void {
  void serviceWorker
    ?.getRegistration()
    .then(async (registration) => {
      if (registration?.waiting && registration.active) await (await load()).applyOnOpen();
    })
    .catch(() => undefined);
}
