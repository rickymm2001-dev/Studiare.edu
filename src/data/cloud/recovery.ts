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
// El enlace regresó con error (venció o ya se usó). No abre sesión y no frena al puente, solo lleva a pedir otro
let failed = false;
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
  const changed = arrived || failed;
  active = false;
  arrived = false;
  failed = false;
  if (changed) notify();
}

export function isPasswordRecoveryActive(): boolean {
  return active;
}

/** La sesión nació de un enlace de recuperación y falta llevar al alumno a elegir su contraseña */
export function hasRecoveryLink(): boolean {
  return arrived;
}

/** El enlace del correo regresó con error y hay que llevar a pedir otro */
export function hasRecoveryLinkFailure(): boolean {
  return failed;
}

/** Hay que llevar a la pantalla de recuperar, por un enlace bueno o por uno que falló */
export function hasRecoveryArrival(): boolean {
  return arrived || failed;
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

/** true si el enlace del correo regresó vencido o ya usado (error_code=otp_expired) y sin token */
export function isFailedLinkUrl(href: string): boolean {
  try {
    const url = new URL(href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
    return (hash.get('error_code') ?? url.searchParams.get('error_code')) === 'otp_expired';
  } catch {
    return false;
  }
}

/**
 * Se llama al arrancar la app y otra vez justo antes de crear el cliente de Supabase, que es quien borra la
 * dirección con el token. La marca de la dirección solo frena el reclamo del equipo. Nunca abre el formulario de
 * contraseña, eso lo decide la sesión (isRecentRecoverySession), porque cualquiera puede escribir esa dirección
 */
export function noteRecoveryLinkInUrl(href: string): void {
  if (isRecoveryLinkUrl(href)) markRecoveryLink();
  else if (isFailedLinkUrl(href) && !failed) {
    failed = true;
    notify();
  }
}

/** Métodos de Auth con los que nace una sesión de un enlace o código del correo */
const EMAIL_METHODS = new Set(['recovery', 'magiclink', 'otp']);
/** Una sesión de recuperación vale una hora para elegir la contraseña sin dar la actual */
const RECOVERY_WINDOW_SECONDS = 3600;

/**
 * true si el token de acceso nació hace menos de una hora de un enlace o código del correo, según su claim amr.
 * Solo lee el token propio, no lo verifica (eso lo hace el servidor). Sin esto, una dirección inventada con
 * type=recovery podría abrir el formulario de contraseña sobre una sesión normal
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
