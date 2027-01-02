// Estado de la cuenta en la nube (D-075). Lo actualiza CloudBridge y lo leen las pantallas.
import { create } from 'zustand';
import type { CloudIdentity } from '@/data/cloud/account';
import { cloudConfigured, getCloud } from '@/data/cloud/client';
import type { DataApi } from '@/data/context';

/**
 * Por qué la app cerró la sesión sin que el alumno lo pidiera. other_device, ganó otro dispositivo.
 * device_limit, el servidor no dejó cambiar de dispositivo por el límite diario (solo con blockSwitching).
 * device_verify, es un equipo nuevo y falta el código del correo
 */
export type SignOutReason = 'other_device' | 'device_limit' | 'device_verify';

export type CloudState =
  | { status: 'off' }
  | { status: 'checking' }
  | { status: 'signed-out'; reason?: 'other_device' | 'device_verify' }
  // retryAt, la hora en milisegundos en que podrá volver a cambiar de dispositivo, o null si no se sabe
  | { status: 'signed-out'; reason: 'device_limit'; retryAt: number | null }
  | { status: 'linked'; identity: CloudIdentity }
  | { status: 'error' };

export const useCloud = create<{ state: CloudState; set: (state: CloudState) => void }>()(
  (set) => ({
    state: cloudConfigured() ? { status: 'checking' } : { status: 'off' },
    set: (state) => {
      set({ state });
    },
  }),
);

/**
 * Espera a que la app termine de revisar la sesión (deja de estar en checking). Una pantalla que pide algo a la nube
 * al abrirse de cero, como la que regresa de Stripe, lo usa para no mandar la petición con la llave pública y
 * recibir un permiso negado que parece un error del alumno. Si la sesión nunca se resuelve, el tiempo la suelta
 */
export function whenSessionChecked(timeoutMs = 10_000): Promise<void> {
  if (useCloud.getState().state.status !== 'checking') return Promise.resolve();
  return new Promise((resolve) => {
    const stop = () => {
      unsubscribe();
      clearTimeout(timer);
      resolve();
    };
    const unsubscribe = useCloud.subscribe((store) => {
      if (store.state.status !== 'checking') stop();
    });
    const timer = setTimeout(stop, timeoutMs);
  });
}

/** Cuánto se espera a que se una la cuenta de quien acaba de entrar antes de volver a pedirle que entre */
export const JUST_ENTERED_MS = 8_000;
let enteredAt = 0;

/**
 * La pantalla de Entrar regresa de inmediato, y la cuenta tarda un momento más en unirse. Con esta marca la pantalla a la
 * que regresa espera en vez de pedir la entrada otra vez. Se borra en cuanto la cuenta queda unida
 */
export function markJustEntered(): void {
  enteredAt = Date.now();
  const unsubscribe = useCloud.subscribe(({ state }) => {
    if (state.status !== 'linked') return;
    enteredAt = 0;
    unsubscribe();
  });
}

/** Lo que falta de esa espera, en milisegundos. Cero si nadie acaba de entrar */
export function justEnteredLeft(): number {
  return Math.max(0, enteredAt + JUST_ENTERED_MS - Date.now());
}

/**
 * Estado al quedar sin sesión. Si ya se sabía el motivo, como other_device, lo conserva, porque el
 * aviso de que la sesión se cerró llega antes que el SIGNED_OUT de Supabase y no debe borrarlo
 */
export function signedOutState(previous: CloudState): CloudState {
  return previous.status === 'signed-out' && previous.reason ? previous : { status: 'signed-out' };
}

/** Sube alias y datos de cuenta si hay cuenta en la nube conectada. No hace nada sin ella */
export async function pushAccountIfLinked(api: Pick<DataApi, 'repos'>, userId: string) {
  const state = useCloud.getState().state;
  const cloud = getCloud();
  if (!cloud || state.status !== 'linked') return;
  // El enlace con la nube (cuenta, avatar y detalles) pesa unos KB y solo se usa aquí, con la nube conectada, así
  // que se baja al usarse y no cuenta en el JavaScript inicial (14.4)
  const { pushLocalAccount } = await import('@/data/usecases/cloudLink');
  await pushLocalAccount(api, cloud, state.identity.authId, userId);
}
