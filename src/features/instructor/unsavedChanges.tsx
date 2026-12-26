// Aviso al salir con cambios sin guardar en el panel del instructor. Al cerrar o recargar la pestaña pregunta el
// navegador. Al cambiar de pantalla dentro de la app pregunta un solo aviso, que monta UnsavedChangesArea alrededor del
// panel, porque el router admite un solo bloqueador a la vez. Abrir o cerrar una clase o un panel cambia solo lo que va
// después de #, y eso no es salir. UnsavedScope dice además si algo de adentro va a medias, para no desmontarlo (una
// clase que se pasa a otra unidad). Los formularios avisan con los hooks de useUnsavedChanges.ts
import { useContext, useEffect, type ReactNode } from 'react';
import { UNSAFE_DataRouterContext } from 'react-router';
import { UnsavedChangesGuard } from '@/features/shared/UnsavedChangesGuard';
import { text } from './instructorState';
import { ScopeContext, UnsavedContext, useRegistry } from './useUnsavedChanges';

/** Avisa con onChange si algo de adentro tiene cambios sin guardar o va a medias */
export function UnsavedScope({
  onChange,
  children,
}: {
  onChange: (busy: boolean) => void;
  children: ReactNode;
}) {
  const [busy, register] = useRegistry();
  useEffect(() => {
    onChange(busy);
  }, [busy, onChange]);
  return <ScopeContext value={register}>{children}</ScopeContext>;
}

/**
 * Junta los avisos de los formularios de adentro y pregunta una sola vez al cambiar de pantalla. Si alguno trae su propio
 * texto, como una subida de varias clases a medias, el aviso usa ese
 */
export function UnsavedChangesArea({ children }: { children: ReactNode }) {
  const [dirty, register, own] = useRegistry();
  // El bloqueador solo existe en un router con datos, que es el de la app. Las pruebas que pintan una pantalla suelta en
  // otro router se quedan con el aviso del navegador
  const blockable = useContext(UNSAFE_DataRouterContext) !== null;
  return (
    <UnsavedContext value={register}>
      {children}
      {blockable && dirty ? (
        <UnsavedChangesGuard dirty text={own ?? text.unsaved} warnOnUnload={false} />
      ) : null}
    </UnsavedContext>
  );
}
