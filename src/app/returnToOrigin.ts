// Vuelve a la pantalla de origen cuando el alumno termina de entrar por un camino que sale de la página, como el
// enlace del correo o Google. Las pantallas de entrar y crear cuenta ya regresan solas cuando el código se escribe
// ahí (src/features/access). Aquí se cubre lo demás, y se anota qué pantalla vio el alumno antes de llegar a ellas.
// Sin React, para probarlo aparte. Lo arranca App.tsx.
import { peekReturnPath, takeReturnPath, noteVisitedPath } from '@/data/cloud/returnPath';
import { accessLaneText } from '@/i18n/lanes/access';
import { useAccess } from './accessState';
import { useCloud } from './cloudState';

/** Lo mínimo del router que se usa. El router de React Router lo cumple */
export interface OriginRouter {
  state: { location: { pathname: string; search: string; hash: string } };
  subscribe: (listener: (state: OriginRouter['state']) => void) => () => void;
  navigate: (to: string, options?: { replace?: boolean }) => unknown;
}

const ENTRY_PATHS: readonly string[] = Object.values(accessLaneText.paths);

/** Donde un alumno que acaba de entrar todavía no eligió nada, y por eso sí se le puede llevar a su origen */
function isLandingPath(pathname: string): boolean {
  return pathname === '/' || ENTRY_PATHS.includes(pathname);
}

/** La sesión ya abrió y no falta nada por completar. Hasta entonces la compuerta de acceso tapa la app */
function isReadyToLeave(): boolean {
  if (useCloud.getState().state.status !== 'linked') return false;
  const { signup, mfa } = useAccess.getState();
  if (signup.status !== 'none') return false;
  return mfa.status === 'not-required' || mfa.status === 'verified' || mfa.status === 'unknown';
}

export function startReturnToOrigin(router: OriginRouter): () => void {
  const note = (location: { pathname: string; search: string; hash: string }) => {
    noteVisitedPath(`${location.pathname}${location.search}${location.hash}`);
  };
  note(router.state.location);
  const stopRouter = router.subscribe((state) => {
    note(state.location);
  });

  const tryReturn = () => {
    if (!isReadyToLeave() || peekReturnPath() === null) return;
    const target = takeReturnPath();
    const { pathname } = router.state.location;
    if (target && isLandingPath(pathname)) void router.navigate(target, { replace: true });
  };
  const stopCloud = useCloud.subscribe(tryReturn);
  const stopAccess = useAccess.subscribe(tryReturn);
  // Por si la sesión ya estaba lista cuando arrancó, como al abrir el enlace con la cuenta ya completa
  tryReturn();

  return () => {
    stopRouter();
    stopCloud();
    stopAccess();
  };
}
