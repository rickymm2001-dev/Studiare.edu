// Aviso al salir con cambios sin guardar (B3 del plan del cambio, comentarios 4 y 16). Dentro de la
// app, el bloqueador del router pregunta antes de salir y deja seguir editando o salir sin guardar.
// Editar perfil avisa al cambiar de pantalla y Ajustes del repaso al cerrar el panel con Escape, la X,
// el fondo o el botón de atrás. Al cerrar o recargar la pestaña, el navegador muestra su propio aviso
// si se pide. Solo se monta mientras se edita, porque el router admite un solo bloqueador a la vez.
import { useCallback } from 'react';
import { useBeforeUnload, useBlocker, type BlockerFunction, type Location } from 'react-router';
import { t } from '@/i18n/es-MX';
import { UnsavedChangesAlert, type UnsavedChangesText } from './UnsavedChangesAlert';

export type { UnsavedChangesText };

/** Salir es cambiar de pantalla. Cambiar el ancla o la búsqueda de la misma página no lo es */
const leavesScreen = (current: Location, next: Location) => current.pathname !== next.pathname;

export function UnsavedChangesGuard({
  dirty,
  leaves = leavesScreen,
  text = t.settingsPage.unsaved,
  warnOnUnload = true,
}: {
  dirty: boolean;
  /** Qué cambio de dirección cuenta como salir. Conviene una función fija, fuera del componente */
  leaves?: (current: Location, next: Location) => boolean;
  text?: UnsavedChangesText;
  /** Pide también el aviso del navegador al cerrar o recargar la pestaña */
  warnOnUnload?: boolean;
}) {
  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) => dirty && leaves(currentLocation, nextLocation),
    [dirty, leaves],
  );
  const blocker = useBlocker(shouldBlock);
  useBeforeUnload(
    useCallback(
      (event: BeforeUnloadEvent) => {
        if (dirty && warnOnUnload) event.preventDefault();
      },
      [dirty, warnOnUnload],
    ),
  );
  return (
    <UnsavedChangesAlert
      open={blocker.state === 'blocked'}
      text={text}
      onStay={() => {
        blocker.reset?.();
      }}
      onLeave={() => {
        blocker.proceed?.();
      }}
    />
  );
}
