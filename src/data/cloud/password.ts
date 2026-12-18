// Acceso con correo y contraseña (A1). El correo se verifica una sola vez, al crear la cuenta. La sesión
// se recuerda. El código por correo solo se pide en un dispositivo nuevo o al recuperar la contraseña. Aquí
// viven las llamadas a Supabase Auth y las reglas de la contraseña, sin React. Cada llamada responde con un
// resultado con motivo y nunca lanza. Al servidor solo viajan el correo y la contraseña, y la contraseña nunca
// se guarda ni se escribe en ningún registro.
import type { SupabaseClient } from '@supabase/supabase-js';
import { EMAIL_CODE, isInvitationRejection } from './account';

/** Largo de la contraseña. El máximo es el que acepta bcrypt, que usa Supabase Auth */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 72;

/** Por qué una contraseña no sirve. Null si sirve */
export type PasswordProblem = 'short' | 'long' | 'weak' | 'same_as_email';

/**
 * Revisa la contraseña antes de mandarla. Pide de 10 a 72 caracteres con al menos una letra y un número, y
 * que no sea el correo. Es una ayuda para quien escribe. La regla que vale es la del proyecto de Supabase
 */
export function passwordProblem(password: string, email = ''): PasswordProblem | null {
  if (password.length < PASSWORD_MIN) return 'short';
  // Supabase Auth corta en 72 bytes. Se cuentan bytes y no letras para que una contraseña con acentos no se corte
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) return 'long';
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return 'weak';
  const mail = email.trim().toLowerCase();
  if (mail && password.toLowerCase() === mail) return 'same_as_email';
  return null;
}

type Reason = 'rate_limited' | 'failed';
/**
 * Lo que puede salir mal al pedir que Supabase mande un correo. email_rate_limited es el tope de correos por hora
 * del proyecto (over_email_send_rate_limit, 429), distinto de rate_limited, que son demasiados intentos seguidos.
 * El primero se arregla esperando un buen rato, el segundo unos minutos, y la pantalla lo dice distinto
 */
export type SendReason = Reason | 'email_rate_limited';

function statusOf(error: unknown): number | undefined {
  return typeof error === 'object' &&
    error !== null &&
    typeof (error as { status?: unknown }).status === 'number'
    ? (error as { status: number }).status
    : undefined;
}

function codeOf(error: unknown): string {
  return typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code
    : '';
}

function sendReasonOf(error: unknown): SendReason {
  if (codeOf(error) === 'over_email_send_rate_limit') return 'email_rate_limited';
  return statusOf(error) === 429 ? 'rate_limited' : 'failed';
}

// ===================================================================== Crear la cuenta
export type SignUpResult =
  /** La cuenta se creó y falta el código que llegó al correo */
  | { ok: true; needsCode: true }
  /** El proyecto no pide confirmar el correo y la sesión ya abrió */
  | { ok: true; needsCode: false }
  | {
      ok: false;
      reason: SendReason | 'invitation_required' | 'weak_password' | 'already_registered';
    };

/**
 * Crea la cuenta con correo y contraseña. Supabase manda al correo un enlace y un código para verificarlo.
 * Si el correo ya tiene una cuenta confirmada, Supabase contesta 200 sin mandar nada y devuelve un usuario sin
 * identidades. Ese caso se distingue aquí, porque sin esto la pantalla diría que mandó un código que nunca
 * llega. Una cuenta sin confirmar sí trae identidades y recibe otro código, así que sigue por el camino normal
 */
export async function signUpWithPassword(
  cloud: SupabaseClient,
  input: { email: string; password: string; redirectTo: string },
): Promise<SignUpResult> {
  try {
    const { data, error } = await cloud.auth.signUp({
      email: input.email,
      password: input.password,
      options: { emailRedirectTo: input.redirectTo },
    });
    if (error) {
      if (isInvitationRejection(error)) return { ok: false, reason: 'invitation_required' };
      if (codeOf(error) === 'weak_password') return { ok: false, reason: 'weak_password' };
      return { ok: false, reason: sendReasonOf(error) };
    }
    if (hasNoIdentities(data.user)) return { ok: false, reason: 'already_registered' };
    return { ok: true, needsCode: !data.session };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Un usuario con la lista de identidades vacía es la respuesta de Supabase a un registro repetido */
function hasNoIdentities(user: { identities?: unknown } | null | undefined): boolean {
  return Array.isArray(user?.identities) && user.identities.length === 0;
}

/** Manda otra vez el código de verificación del registro */
export async function resendSignupCode(
  cloud: SupabaseClient,
  input: { email: string; redirectTo: string },
): Promise<{ ok: true } | { ok: false; reason: SendReason }> {
  try {
    const { error } = await cloud.auth.resend({
      type: 'signup',
      email: input.email,
      options: { emailRedirectTo: input.redirectTo },
    });
    if (!error) return { ok: true };
    return { ok: false, reason: sendReasonOf(error) };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ===================================================================== Entrar
export type SignInResult =
  { ok: true } | { ok: false; reason: Reason | 'invalid_credentials' | 'email_not_confirmed' };

/** Entra con correo y contraseña. La sesión queda guardada en este navegador */
export async function signInWithPassword(
  cloud: SupabaseClient,
  input: { email: string; password: string },
): Promise<SignInResult> {
  try {
    const { error } = await cloud.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });
    if (!error) return { ok: true };
    const code = codeOf(error);
    if (code === 'email_not_confirmed') return { ok: false, reason: 'email_not_confirmed' };
    if (statusOf(error) === 429) return { ok: false, reason: 'rate_limited' };
    // Correo o contraseña mal, sin decir cuál de las dos
    if (code === 'invalid_credentials' || statusOf(error) === 400) {
      return { ok: false, reason: 'invalid_credentials' };
    }
    return { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ===================================================================== Códigos del correo
/** Para qué es el código. signup verifica el correo al crear la cuenta, email prueba un dispositivo nuevo */
export type CodePurpose = 'signup' | 'email' | 'recovery';

export type VerifyResult =
  { ok: true } | { ok: false; reason: 'invalid' | 'rate_limited' | 'failed' };

/** Verifica un código de 6 a 10 dígitos del correo y abre la sesión. Los dígitos ya vienen sin espacios */
export async function verifyAccessCode(
  cloud: SupabaseClient,
  input: { email: string; code: string; purpose: CodePurpose },
): Promise<VerifyResult> {
  if (!EMAIL_CODE.test(input.code)) return { ok: false, reason: 'invalid' };
  try {
    const { data, error } = await cloud.auth.verifyOtp({
      email: input.email,
      token: input.code,
      type: input.purpose,
    });
    if (!error && data.session) return { ok: true };
    const status = statusOf(error);
    if (status === 429) return { ok: false, reason: 'rate_limited' };
    // Un código vencido, ya usado o mal escrito responde con un error 4xx
    if (status !== undefined && status >= 400 && status < 500)
      return { ok: false, reason: 'invalid' };
    return { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/**
 * Pide el código para un dispositivo nuevo. Es el mismo código por correo de siempre, pero nunca crea una
 * cuenta (shouldCreateUser en false), porque a este paso solo llega quien ya tiene una
 */
export async function requestDeviceCode(
  cloud: SupabaseClient,
  input: { email: string; redirectTo: string },
): Promise<{ ok: true } | { ok: false; reason: SendReason }> {
  try {
    const { error } = await cloud.auth.signInWithOtp({
      email: input.email,
      options: { shouldCreateUser: false, emailRedirectTo: input.redirectTo },
    });
    if (!error) return { ok: true };
    return { ok: false, reason: sendReasonOf(error) };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ===================================================================== Olvidé mi contraseña
/**
 * Manda al correo el enlace y el código para recuperar la contraseña. Responde ok aunque el correo no tenga
 * cuenta, porque Supabase tampoco lo dice, y así nadie averigua quién tiene una
 */
export async function requestPasswordReset(
  cloud: SupabaseClient,
  input: { email: string; redirectTo: string },
): Promise<{ ok: true } | { ok: false; reason: Reason }> {
  try {
    const { error } = await cloud.auth.resetPasswordForEmail(input.email, {
      redirectTo: input.redirectTo,
    });
    if (!error) return { ok: true };
    // Aquí los dos topes (de correos y de intentos) son rate_limited, porque la pantalla dice lo mismo para los dos
    return { ok: false, reason: statusOf(error) === 429 ? 'rate_limited' : 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type UpdatePasswordResult =
  | { ok: true }
  | {
      ok: false;
      reason: Reason | 'weak_password' | 'same_password' | 'needs_recent_login' | 'needs_mfa';
    };

/** Pone la contraseña nueva a la sesión abierta. Sirve al recuperar y en Cambiar contraseña */
export async function updatePassword(
  cloud: SupabaseClient,
  password: string,
): Promise<UpdatePasswordResult> {
  try {
    const { error } = await cloud.auth.updateUser({ password });
    if (!error) return { ok: true };
    const code = codeOf(error);
    if (code === 'weak_password') return { ok: false, reason: 'weak_password' };
    if (code === 'same_password') return { ok: false, reason: 'same_password' };
    // Cuenta con segundo factor. Auth pide una sesión aal2 para cambiar la contraseña
    if (code === 'insufficient_aal') return { ok: false, reason: 'needs_mfa' };
    if (code === 'reauthentication_needed') return { ok: false, reason: 'needs_recent_login' };
    return { ok: false, reason: statusOf(error) === 429 ? 'rate_limited' : 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/**
 * Cambiar contraseña con la actual. Primero se comprueba la actual con una entrada nueva, porque el
 * cambio sin comprobarla le daría la cuenta a quien encuentre una sesión abierta. La entrada de comprobación
 * abre una sesión nueva del mismo dispositivo, que el servidor toma como la misma por su device_id
 */
export async function changePassword(
  cloud: SupabaseClient,
  input: { email: string; current: string; next: string },
): Promise<UpdatePasswordResult | { ok: false; reason: 'wrong_current' }> {
  const check = await signInWithPassword(cloud, { email: input.email, password: input.current });
  if (!check.ok) {
    return check.reason === 'invalid_credentials'
      ? { ok: false, reason: 'wrong_current' }
      : { ok: false, reason: check.reason === 'rate_limited' ? 'rate_limited' : 'failed' };
  }
  return updatePassword(cloud, input.next);
}

// ===================================================================== Cambiar el correo
export type ChangeEmailResult =
  /**
   * Supabase aceptó el cambio. pending es true cuando falta confirmar desde el correo, que es lo normal. El correo
   * de la cuenta sigue siendo el de antes hasta que se confirma
   */
  | { ok: true; pending: boolean }
  | {
      ok: false;
      reason:
        | SendReason
        | 'wrong_current'
        | 'same_email'
        | 'email_taken'
        | 'invalid_email'
        | 'needs_recent_login'
        | 'needs_mfa';
    };

/**
 * Pide cambiar el correo de la cuenta. Primero comprueba la contraseña actual, igual que Cambiar contraseña, para
 * que una sesión abierta y olvidada no baste para llevarse la cuenta. Después Supabase Auth manda un enlace de
 * confirmación al correo nuevo (y, con el cambio seguro de correo prendido en el proyecto, otro al de antes).
 * Mientras no se confirme, la cuenta conserva su correo y se sigue entrando con él
 */
export async function changeEmail(
  cloud: SupabaseClient,
  input: { email: string; current: string; next: string; redirectTo: string },
): Promise<ChangeEmailResult> {
  if (input.next.trim().toLowerCase() === input.email.trim().toLowerCase()) {
    return { ok: false, reason: 'same_email' };
  }
  const check = await signInWithPassword(cloud, { email: input.email, password: input.current });
  if (!check.ok) {
    return check.reason === 'invalid_credentials'
      ? { ok: false, reason: 'wrong_current' }
      : { ok: false, reason: check.reason === 'rate_limited' ? 'rate_limited' : 'failed' };
  }
  try {
    const { data, error } = await cloud.auth.updateUser(
      { email: input.next },
      { emailRedirectTo: input.redirectTo },
    );
    if (!error) {
      // Sin confirmación de correo en el proyecto el cambio entra de una vez y el usuario ya trae el correo nuevo
      const changed = data.user.email?.toLowerCase() === input.next.toLowerCase();
      return { ok: true, pending: !changed };
    }
    const code = codeOf(error);
    if (code === 'email_exists') return { ok: false, reason: 'email_taken' };
    if (code === 'email_address_invalid' || code === 'email_address_not_authorized') {
      return { ok: false, reason: 'invalid_email' };
    }
    if (code === 'insufficient_aal') return { ok: false, reason: 'needs_mfa' };
    if (code === 'reauthentication_needed') return { ok: false, reason: 'needs_recent_login' };
    return { ok: false, reason: sendReasonOf(error) };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
