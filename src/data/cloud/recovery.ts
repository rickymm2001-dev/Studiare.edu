// Recuperar la contraseña en curso (A1). La sesión que abre el código de recuperación, o el enlace del correo,
// existe solo para elegir la contraseña nueva. Si el puente de la nube la tratara como una entrada normal,
// reclamaría el dispositivo, un equipo nuevo recibiría DV003 y la app lo sacaría antes de poder guardar la
// contraseña. Mientras esta marca esté puesta, el puente ni une la cuenta ni reclama. Al terminar se quita y se
// vuelve a revisar, y ahí sí aplican el código del equipo nuevo y el resto de reglas. Vive solo en memoria de
// esta pestaña.
//
// Hay dos marcas. active dice que la sesión es de recuperación (el puente espera). arrived dice que la sesión
// nació de un ENLACE del correo y que la app aún tiene que llevar al alumno a elegir su contraseña, porque el
// enlace ya gastó el código y nadie lo teclea. La marca de llegada se pone antes de que React monte, en cuanto
// se crea el cliente de Supabase, que es antes de que el SDK borre la dirección con el token, y también con el
// evento PASSWORD_RECOVERY, que es lo que emite el SDK cuando la dirección trae type=recovery.
let active = false;
let arrived = false;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

export function beginPasswordRecovery(): void {
  active = true;
}

export function endPasswordRecovery(): void {
  const changed = arrived;
  active = false;
  arrived = false;
  if (changed) notify();
}

export function isPasswordRecoveryActive(): boolean {
  return active;
}

/** La sesión nació de un enlace de recuperación y falta llevar al alumno a elegir su contraseña */
export function hasRecoveryLink(): boolean {
  return arrived;
}

/** Marca que la sesión actual nació de un enlace de recuperación. El puente deja de reclamar hasta que termine */
export function markRecoveryLink(): void {
  active = true;
  if (!arrived) {
    arrived = true;
    notify();
  }
}

/** Para useSyncExternalStore. Devuelve la función que quita la suscripción */
export function subscribeRecoveryLink(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * true si la dirección trae el regreso del enlace de recuperación de Supabase, que con el flujo implicit viene
 * en el fragmento (#access_token=...&type=recovery). Pura, para probarla aparte
 */
export function isRecoveryLinkUrl(href: string): boolean {
  try {
    const url = new URL(href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
    if (hash.get('type') === 'recovery' && hash.has('access_token')) return true;
    // Algunos proyectos regresan los parámetros en la consulta
    return url.searchParams.get('type') === 'recovery' && url.searchParams.has('access_token');
  } catch {
    return false;
  }
}

/** Llámala justo antes de crear el cliente de Supabase, que es quien borra la dirección con el token */
export function noteRecoveryLinkInUrl(href: string): void {
  if (isRecoveryLinkUrl(href)) markRecoveryLink();
}
