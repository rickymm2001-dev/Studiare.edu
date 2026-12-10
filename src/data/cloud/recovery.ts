// Recuperar la contraseña en curso (A1). La sesión que abre el código de recuperación, o el enlace del correo,
// existe solo para elegir la contraseña nueva. Si el puente de la nube la tratara como una entrada normal,
// reclamaría el dispositivo, un equipo nuevo recibiría DV003 y la app lo sacaría antes de poder guardar la
// contraseña. Mientras esta marca esté puesta, el puente ni une la cuenta ni reclama. Al terminar se quita y se
// vuelve a revisar, y ahí sí aplican el código del equipo nuevo y el resto de reglas. Vive solo en memoria de
// esta pestaña.
//
// Hay cuatro piezas, todas en memoria de esta pestaña (nada en sessionStorage ni localStorage). active dice que la
// sesión es de recuperación (el puente espera). pending guarda el access_token que traía la dirección del enlace del
// correo, anotado al arrancar. verified dice que el SDK ya validó ESE token (emitió PASSWORD_RECOVERY con una sesión
// cuyo access_token es el pendiente), y solo entonces la pantalla abre «Contraseña nueva». lapsed dice que había
// token pendiente y nunca se verificó (venció, ya se usó o es inventado). Se ata el permiso al token concreto del
// enlace porque cualquiera puede escribir #access_token=x&type=recovery sobre una sesión abierta, y el SDK conserva
// esa sesión cuando el token de la dirección falla. Otra pestaña o la página de los migrados también reciben el
// evento PASSWORD_RECOVERY, pero no tienen token pendiente propio, así que no marcan nada.
let active = false;
let pending: string | null = null;
let verified = false;
let lapsed = false;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

export function beginPasswordRecovery(): void {
  active = true;
}

/** Termina la recuperación. Limpia el token pendiente y las marcas. Se llama al guardar, al cancelar y al cerrar sesión */
export function endPasswordRecovery(): void {
  const changed = verified || lapsed || pending !== null;
  active = false;
  pending = null;
  verified = false;
  lapsed = false;
  if (changed) notify();
}

export function isPasswordRecoveryActive(): boolean {
  return active;
}

/** El SDK ya validó el token del enlace. Falta llevar al alumno a elegir su contraseña */
export function hasRecoveryLink(): boolean {
  return verified;
}

/** La dirección traía un token de recuperación y todavía no se verifica ni se descarta */
export function hasPendingRecoveryLink(): boolean {
  return pending !== null && !verified;
}

/** El token de la dirección nunca se verificó. Hay que llevar a pedir otro enlace */
export function hasRecoveryLapsed(): boolean {
  return lapsed;
}

/** Hay que llevar a la pantalla de recuperar, por un enlace verificado o por uno que no sirvió */
export function hasRecoveryArrival(): boolean {
  return verified || lapsed;
}

/**
 * Llega PASSWORD_RECOVERY con la sesión nueva. Se marca solo si su access_token es EXACTAMENTE el pendiente de
 * esta pestaña. Devuelve si marcó
 */
export function confirmRecoveryLink(accessToken: string | null | undefined): boolean {
  if (!pending || !accessToken || accessToken !== pending || verified) return false;
  active = true;
  verified = true;
  lapsed = false;
  notify();
  return true;
}

/** Ya inicializó la nube y el token pendiente no se verificó. Se descarta y se lleva a pedir otro enlace */
export function lapsePendingRecovery(): void {
  if (pending === null || verified) return;
  pending = null;
  active = false;
  lapsed = true;
  notify();
}

/** Para useSyncExternalStore. Devuelve la función que quita la suscripción */
export function subscribeRecoveryLink(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function linkToken(href: string): string | null {
  try {
    const url = new URL(href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
    // Algunos proyectos regresan los parámetros en la consulta
    for (const params of [hash, url.searchParams]) {
      const token = params.get('access_token');
      if (params.get('type') === 'recovery' && token) return token;
    }
    return null;
  } catch {
    return null;
  }
}

/** true si la dirección trae el regreso del enlace de recuperación (#access_token=...&type=recovery). Pura */
export function isRecoveryLinkUrl(href: string): boolean {
  return linkToken(href) !== null;
}

/**
 * Se llama al arrancar la app (main.tsx) y otra vez justo antes de crear el cliente de Supabase, que es quien borra
 * la dirección con el token. Guarda el access_token como pendiente y frena el reclamo del equipo. NUNCA abre el
 * formulario de contraseña, eso lo hace confirmRecoveryLink cuando el SDK valida ese mismo token
 */
export function noteRecoveryLinkInUrl(href: string): void {
  const token = linkToken(href);
  if (!token || pending === token) return;
  pending = token;
  verified = false;
  lapsed = false;
  active = true;
  notify();
}

/** Métodos de Auth con los que nace una sesión de un enlace o código del correo. Con el flujo implicit sale otp */
const EMAIL_METHODS = new Set(['recovery', 'magiclink', 'otp']);
/** Una sesión de recuperación vale una hora para elegir la contraseña sin dar la actual */
const RECOVERY_WINDOW_SECONDS = 3600;

/**
 * true si el token de acceso nació hace menos de una hora de un enlace o código del correo, según su claim amr.
 * Es una defensa extra, la condición necesaria es la marca verificada. Solo lee el token propio, no lo verifica
 * (eso lo hace el servidor)
 */
export function isRecentRecoverySession(
  accessToken: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  try {
    const payload = accessToken?.split('.')[1];
    if (!payload) return false;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims: unknown = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
    const amr = (claims as { amr?: unknown }).amr;
    if (!Array.isArray(amr)) return false;
    const nowSeconds = nowMs / 1000;
    return amr.some((entry: unknown) => {
      if (typeof entry !== 'object' || entry === null) return false;
      const { method, timestamp } = entry as { method?: unknown; timestamp?: unknown };
      return (
        typeof method === 'string' &&
        EMAIL_METHODS.has(method) &&
        typeof timestamp === 'number' &&
        nowSeconds - timestamp < RECOVERY_WINDOW_SECONDS &&
        timestamp - nowSeconds < 300
      );
    });
  } catch {
    return false;
  }
}
