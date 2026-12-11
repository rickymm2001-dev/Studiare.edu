// Ayudas de las pantallas de acceso (A1). Sin React, para probarlas aparte.
import { AccountSchema } from '@/data/schemas/people';

/** A dónde regresa el enlace del correo. La raíz de la app, con o sin dominio propio */
export function redirectUrl(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).toString();
}

/** Un correo bien escrito, con el mismo esquema que usa el resto de la app */
export function isValidEmail(email: string): boolean {
  return AccountSchema.shape.email.safeParse(email.trim()).success;
}

/** El correo como se manda a Supabase, sin espacios y en minúsculas */
export function cleanEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Una fecha en palabras, como 12 de enero */
export function shortDate(millis: number): string {
  if (!Number.isFinite(millis) || millis <= 0) return '';
  return new Date(millis).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
}

/**
 * El correo que otra pantalla de acceso dejó en el estado de la navegación, para no pedirlo dos veces. Viaja
 * en el estado y no en la dirección, para que el correo no quede en el historial ni en los registros
 */
export function emailFromState(state: unknown): string {
  if (typeof state !== 'object' || state === null) return '';
  const email = (state as { email?: unknown }).email;
  return typeof email === 'string' ? email : '';
}

/**
 * A dónde volver después de entrar o crear la cuenta, si la pantalla de acceso se abrió desde la ficha de un curso
 * (state.from). Solo vale una ruta del catálogo de cursos, así el estado no puede mandar al alumno a otro lado.
 * Sin ella, o con cualquier otra cosa, es null y la pantalla va a Inicio
 */
export function returnPathFromState(state: unknown): string | null {
  if (typeof state !== 'object' || state === null) return null;
  const from = (state as { from?: unknown }).from;
  return typeof from === 'string' && /^\/cursos(?:[/?]|$)/.test(from) ? from : null;
}
