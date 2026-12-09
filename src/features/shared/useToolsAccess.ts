// Si el alumno tiene las herramientas (Apuntes y Repasar) abiertas, en la construcción de pregrado (C2). La
// pregunta se contesta con hasToolsAccess sobre my_access, y la regla vive solo allí, porque está pendiente de
// confirmar con el dueño del producto. Aquí solo se consulta y se recuerda.
// - Guarda el último valor conocido por usuario en localStorage, para que Apuntes y Repasar sigan abriendo sin
//   conexión y no parpadeen al entrar
// - Sin servidor configurado se considera abierto
// - Si la consulta falla y no hay valor conocido, no abre ni dice que no tiene acceso. Marca failed para que la
//   pantalla avise y ofrezca reintentar
// - Vuelve a consultar al montar y al volver a la pestaña
import { useCallback, useEffect, useRef, useState } from 'react';
import { cloudConfigured } from '@/data/cloud/client';
import { hasToolsAccess } from '@/data/catalog/coverage';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import { defaultLoadAccess } from '@/features/store/loaders';

export const TOOLS_ACCESS_KEY = 'studiare.tools-access.v1';

/** Null es que no hay servidor configurado */
export type LoadToolsAccess = () => Promise<MyAccessResult | null>;

export const defaultLoadToolsAccess: LoadToolsAccess = () =>
  cloudConfigured() ? defaultLoadAccess() : Promise.resolve(null);

function keyFor(userId: string): string {
  return `${TOOLS_ACCESS_KEY}.${userId}`;
}

function readKnown(userId: string, storage: Pick<Storage, 'getItem'> | null): boolean | undefined {
  try {
    const raw = storage?.getItem(keyFor(userId)) ?? null;
    if (raw === null) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && 'open' in parsed) {
      const { open } = parsed;
      return typeof open === 'boolean' ? open : undefined;
    }
  } catch {
    // Un valor ilegible se ignora, como si no hubiera
  }
  return undefined;
}

function writeKnown(
  userId: string,
  open: boolean,
  storage: Pick<Storage, 'setItem'> | null,
): void {
  try {
    storage?.setItem(keyFor(userId), JSON.stringify({ open }));
  } catch {
    // Sin espacio o sin permiso. Solo se pierde la memoria para la próxima vez
  }
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export interface ToolsAccess {
  /** true abre, false cierra y undefined todavía no se sabe */
  open: boolean | undefined;
  /** No se pudo comprobar y no hay valor conocido. La pantalla avisa y ofrece reintentar */
  failed: boolean;
  retry: () => void;
}

export interface UseToolsAccessOptions {
  load?: LoadToolsAccess;
  now?: () => Date;
  storage?: Storage | null;
}

interface Known {
  userId: string;
  open: boolean | undefined;
  failed: boolean;
}

export function useToolsAccess(userId: string, options: UseToolsAccessOptions = {}): ToolsAccess {
  const { load = defaultLoadToolsAccess, now = () => new Date(), storage } = options;
  const store = storage === undefined ? defaultStorage() : storage;
  const [state, setState] = useState<Known>(() => ({
    userId,
    open: readKnown(userId, store),
    failed: false,
  }));
  // Otro usuario en el mismo navegador empieza con lo suyo
  const current: Known =
    state.userId === userId
      ? state
      : { userId, open: readKnown(userId, store), failed: false };
  const latest = useRef({ load, now, store });
  const request = useRef(0);
  useEffect(() => {
    latest.current = { load, now, store };
  });

  const check = useCallback(() => {
    const id = ++request.current;
    const { load: run, now: clock, store: box } = latest.current;
    const fail = () => {
      if (id !== request.current) return;
      // Sin respuesta se conserva lo último que se sabía, y sin eso se avisa
      setState((prev) => ({
        userId,
        open: prev.userId === userId ? prev.open : readKnown(userId, box),
        failed: (prev.userId === userId ? prev.open : readKnown(userId, box)) === undefined,
      }));
    };
    run().then((result) => {
      if (id !== request.current) return;
      if (result === null) {
        setState({ userId, open: true, failed: false });
      } else if (result.ok) {
        const next = hasToolsAccess(result.access, clock());
        writeKnown(userId, next, box);
        setState({ userId, open: next, failed: false });
      } else {
        fail();
      }
    }, fail);
  }, [userId]);

  useEffect(() => {
    check();
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      request.current += 1;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [check]);

  const retry = useCallback(() => {
    setState((prev) => ({ ...prev, failed: false }));
    check();
  }, [check]);

  return { open: current.open, failed: current.failed, retry };
}
