// Época de la sesión de esta pestaña. Lo que el puente de la nube empieza a nombre de una sesión (unir la cuenta,
// reclamar el dispositivo, revisar el registro o el segundo factor) toma un boleto al empezar y lo revisa antes de cada
// escritura. El boleto deja de valer cuando la sesión termina o cambia de persona, así una revisión que se quedó
// esperando a la red no vuelve a abrir el perfil ni tapa la app con Completa tu registro después de cerrar la sesión.
//
// Cerrar la sesión tiene un tramo intermedio. El perfil local se cierra en el acto, pero la sesión de la nube sigue en el
// SDK hasta que el servidor contesta el cierre (auth/v1/logout) y el SDK la quita. Una revisión que empieza en ese tramo,
// por ejemplo la del arranque cuando el alumno toca Cerrar sesión antes de que el SDK termine de bajar, lee esa sesión
// como si siguiera viva. Por eso un boleto tomado mientras se cierra la sesión nunca vale.
// Vive solo en la memoria de esta pestaña y no usa React.

let epoch = 0;
/** El cierre de sesión en curso, o 0 si no hay. Cada cierre tiene su número, así el que termina tarde no suelta otro */
let closing = 0;
let closes = 0;
const listeners = new Set<() => void>();

export interface SessionTicket {
  /** true mientras la sesión con la que empezó la tarea siga siendo la de esta pestaña */
  readonly current: () => boolean;
  /**
   * true mientras ninguna sesión haya terminado o cambiado de persona desde que empezó la tarea, aunque empezara durante
   * un cierre. Sirve para confirmar que ya no hay sesión sin pisar lo de una sesión más nueva
   */
  readonly sameEpoch: () => boolean;
}

/** El boleto de una tarea que empieza ahora */
export function takeSessionTicket(): SessionTicket {
  const start = epoch;
  const startedWhileClosing = closing !== 0;
  return {
    current: () => !startedWhileClosing && epoch === start,
    sameEpoch: () => epoch === start,
  };
}

/** La sesión de esta pestaña terminó o cambió de persona. Lo que empezó antes ya no escribe nada */
export function endSessionEpoch(): void {
  epoch += 1;
  for (const listener of [...listeners]) listener();
}

/**
 * El perfil local se cierra y empieza el cierre de la sesión de la nube. Devuelve con qué avisar que ese cierre terminó,
 * se haya podido o no, para que la siguiente sesión vuelva a contar
 */
export function beginSignOut(): () => void {
  closes += 1;
  const id = closes;
  closing = id;
  endSessionEpoch();
  return () => {
    if (closing === id) closing = 0;
  };
}

/** La nube ya no tiene sesión, porque llegó SIGNED_OUT o porque una lectura vino sin ella. Ningún cierre sigue en curso */
export function settleSignOut(): void {
  closing = 0;
}

/** Avisa cada vez que termina una época. Devuelve con qué dejar de escuchar */
export function onSessionEpochEnd(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
