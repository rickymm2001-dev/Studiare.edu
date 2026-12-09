// Cómo se leen los errores de las funciones de la base de Mis cursos y la tienda (C2). Las funciones piden
// sesión y dispositivo activo por dentro. Sin sesión contestan 28000, desde un dispositivo que no es el activo
// contestan 42501. Cualquier otro error, o una respuesta que no se entiende, es un fallo común

/** Por qué no se pudo leer algo que pide sesión y dispositivo activo */
export type SessionFailure = 'unauthorized' | 'device' | 'failed';

interface RpcErrorLike {
  code?: string;
  status?: number;
  message?: string;
}

/**
 * 28000 o un token rechazado (401) es sin sesión. Un 42501 con permission denied for function es que no hay
 * sesión (el cliente corre como anon y la función no se le concede). Cualquier otro 42501 lo lanza la función
 * misma y es otro dispositivo. Lo demás es un fallo
 */
export function classifySessionError(error: unknown): SessionFailure {
  if (typeof error !== 'object' || error === null) return 'failed';
  const { code, status, message } = error as RpcErrorLike;
  if (code === '28000' || status === 401 || code === 'PGRST301' || code === 'PGRST303') {
    return 'unauthorized';
  }
  if (code === '42501') {
    return typeof message === 'string' && /permission denied for function/i.test(message)
      ? 'unauthorized'
      : 'device';
  }
  return 'failed';
}
