// Los avisos de cambios sin guardar del panel del instructor. Cada formulario avisa con useUnsavedChanges mientras tiene
// algo tecleado y sin guardar. Lo que pierde algo distinto a lo tecleado, como una subida de varias clases a medias, puede
// llevar su propio texto para el aviso. Los componentes que juntan esos avisos viven en unsavedChanges.tsx
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';
import type { UnsavedChangesText } from '@/features/shared/UnsavedChangesAlert';
import { useLeaveGuard } from '@/features/shared/useLeaveGuard';

/** text es lo que dice el aviso por quien avisa. Sin text vale el aviso de cambios sin guardar */
export type Register = (id: string, active: boolean, text?: UnsavedChangesText) => void;

/** El aviso al cambiar de pantalla, uno para todo el panel */
export const UnsavedContext = createContext<Register | null>(null);
/** Lo que va a medias dentro de un pedazo de la pantalla, como una clase abierta */
export const ScopeContext = createContext<Register | null>(null);

interface Entry {
  id: string;
  text: UnsavedChangesText | undefined;
}

/**
 * Quiénes avisaron que van a medias, y cómo avisar. El tercero es el texto propio de cada quien avisa, en el orden en que
 * avisaron, o undefined si no trae uno
 */
export function useRegistry(): [boolean, Register, readonly (UnsavedChangesText | undefined)[]] {
  const [entries, setEntries] = useState<readonly Entry[]>([]);
  const register = useCallback<Register>((id, active, text) => {
    setEntries((before) => {
      const found = before.find((entry) => entry.id === id);
      if (!active) return found ? before.filter((entry) => entry.id !== id) : before;
      if (found) {
        return found.text === text
          ? before
          : before.map((entry) => (entry.id === id ? { id, text } : entry));
      }
      return [...before, { id, text }];
    });
  }, []);
  const texts = useMemo(() => entries.map((entry) => entry.text), [entries]);
  return [entries.length > 0, register, texts];
}

/**
 * Lo que dice el aviso al cambiar de pantalla, con lo que avisó cada quien. Un texto propio vale solo si es lo único que
 * va a medias, porque dice mejor lo que se pierde. Con dos o más textos propios, o con uno y algo escrito sin guardar,
 * vale several, que junta todo lo que se pierde. Sin textos propios vale general. Los textos propios del panel son los de
 * Subir varias clases a media subida, así que several cuenta esas subidas y dice si además hay algo escrito
 */
export function leaveTextOf(
  texts: readonly (UnsavedChangesText | undefined)[],
  general: UnsavedChangesText,
  several: (typed: boolean, uploads: number) => UnsavedChangesText,
): UnsavedChangesText {
  const own = texts.filter((value) => value !== undefined);
  const [only] = own;
  if (only === undefined) return general;
  if (texts.length === 1) return only;
  return several(own.length < texts.length, own.length);
}

function useRegistered(
  register: Register | null,
  active: boolean,
  text?: UnsavedChangesText,
): void {
  const id = useId();
  useEffect(() => {
    if (!register || !active) return;
    register(id, true, text);
  }, [register, id, active, text]);
  // Se quita solo al dejar de avisar o al irse, no cada vez que cambia el texto
  useEffect(() => {
    if (!register || !active) return;
    return () => {
      register(id, false);
    };
  }, [register, id, active]);
}

/**
 * Mientras dirty sea true, salir de la página pide confirmación. Fuera de UnsavedChangesArea solo queda el aviso del
 * navegador al cerrar o recargar. text cambia lo que dice el aviso al cambiar de pantalla. Conviene que sea el mismo
 * objeto mientras no cambie lo que dice
 */
export function useUnsavedChanges(dirty: boolean, text?: UnsavedChangesText): void {
  useLeaveGuard(dirty);
  useRegistered(useContext(UnsavedContext), dirty, text);
  useRegistered(useContext(ScopeContext), dirty);
}

/**
 * Algo que va a medias sin ser un formulario, como un video que sube. Lo sabe el UnsavedScope que lo envuelve, pero no
 * pregunta al cambiar de pantalla
 */
export function useScopeBusy(busy: boolean): void {
  useRegistered(useContext(ScopeContext), busy);
}
