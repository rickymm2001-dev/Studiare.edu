// Si la subida de video ya contestó en esta página que el servidor no la tiene lista (not_configured). Desde ese
// momento ninguna clase abierta invita a subir, ni a subir el original de lo que sigue en YouTube. No se pregunta nada
// al servidor para saberlo, se aprende del primer intento. Vive en memoria, así que al recargar la página se vuelve a
// ofrecer, por si ya quedó configurada
import { useSyncExternalStore } from 'react';

let unavailable = false;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const read = () => unavailable;

function set(next: boolean): void {
  if (unavailable === next) return;
  unavailable = next;
  for (const listener of listeners) listener();
}

/** El servidor contestó que la subida de video no está configurada */
export function markVideoUploadUnavailable(): void {
  set(true);
}

/** Solo para pruebas. Deja la página como recién abierta */
export function resetVideoUploadAvailability(): void {
  set(false);
}

/** true cuando la subida ya contestó not_configured en esta página */
export function useVideoUploadUnavailable(): boolean {
  return useSyncExternalStore(subscribe, read, read);
}
