// Los avisos de cambios sin guardar del panel del instructor. Cada formulario avisa con useUnsavedChanges mientras tiene
// algo tecleado y sin guardar. Los componentes que juntan esos avisos viven en unsavedChanges.tsx
import { createContext, useCallback, useContext, useEffect, useId, useState } from 'react';
import { useLeaveGuard } from '@/features/shared/useLeaveGuard';

export type Register = (id: string, active: boolean) => void;

/** El aviso al cambiar de pantalla, uno para todo el panel */
export const UnsavedContext = createContext<Register | null>(null);
/** Lo que va a medias dentro de un pedazo de la pantalla, como una clase abierta */
export const ScopeContext = createContext<Register | null>(null);

/** Quiénes avisaron que van a medias, y cómo avisar */
export function useRegistry(): [boolean, Register] {
  const [ids, setIds] = useState<readonly string[]>([]);
  const register = useCallback<Register>((id, active) => {
    setIds((before) => {
      if (active) return before.includes(id) ? before : [...before, id];
      return before.includes(id) ? before.filter((other) => other !== id) : before;
    });
  }, []);
  return [ids.length > 0, register];
}

function useRegistered(register: Register | null, active: boolean): void {
  const id = useId();
  useEffect(() => {
    if (!register || !active) return;
    register(id, true);
    return () => {
      register(id, false);
    };
  }, [register, id, active]);
}

/**
 * Mientras dirty sea true, salir de la página pide confirmación. Fuera de UnsavedChangesArea solo queda el aviso del
 * navegador al cerrar o recargar
 */
export function useUnsavedChanges(dirty: boolean): void {
  useLeaveGuard(dirty);
  useRegistered(useContext(UnsavedContext), dirty);
  useRegistered(useContext(ScopeContext), dirty);
}

/**
 * Algo que va a medias sin ser un formulario, como un video que sube. Lo sabe el UnsavedScope que lo envuelve, pero no
 * pregunta al cambiar de pantalla
 */
export function useScopeBusy(busy: boolean): void {
  useRegistered(useContext(ScopeContext), busy);
}
