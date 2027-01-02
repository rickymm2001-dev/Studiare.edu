// Muestra la pantalla solo con sesión. Sin sesión invita a entrar y con la demo vacía invita a
// generarla a quien puede y a los demás a volver a Mi cuenta. Así cada pantalla del alumno trabaja
// siempre con un usuario real de la base activa.
import { LogIn } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { justEnteredLeft } from '@/app/cloudState';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath, type ScreenKey } from '@/app/screens';
import { useSession, type SessionState } from '@/app/session';
import { isPregradoBuild } from '@/config/audience';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { LoadingState } from '@/ui/states/states';
import { DemoEmptyCard } from './DemoEmptyCard';

export type ReadySession = Extract<SessionState, { status: 'ready' }>;

/**
 * El botón del aviso sin sesión. En pregrado lleva a entrar a la cuenta y regresa a la misma pantalla, con el mismo
 * estado de ruta que usa la compra. En el ENARM lleva a la bienvenida, donde se elige el perfil de este dispositivo
 */
export function SignedOutAction({ className = 'self-start' }: { className?: string }) {
  const { pathname, search, hash } = useLocation();
  return (
    <Button asChild className={className}>
      {isPregradoBuild() ? (
        <Link to={accessLaneText.paths.signIn} state={{ from: `${pathname}${search}${hash}` }}>
          <LogIn aria-hidden />
          {t.session.goToWelcome}
        </Link>
      ) : (
        <Link to={screenPath('onboarding')}>
          <LogIn aria-hidden />
          {t.session.goToWelcome}
        </Link>
      )}
    </Button>
  );
}

/**
 * El aviso sin sesión. Lo usan también los paneles con guarda de rol, para que todos digan lo mismo. A quien acaba de
 * entrar no se le pide otra vez mientras su cuenta se une (cloudState.ts)
 */
export function SignedOutCard() {
  const [joining, setJoining] = useState(() => justEnteredLeft() > 0);
  useEffect(() => {
    if (!joining) return;
    const timer = setTimeout(() => {
      setJoining(false);
    }, justEnteredLeft());
    return () => {
      clearTimeout(timer);
    };
  }, [joining]);
  if (joining) return <LoadingState />;
  return (
    <Card aria-labelledby="sin-sesion">
      <CardHeader>
        <CardTitle id="sin-sesion">{t.session.signedOutTitle}</CardTitle>
        <CardDescription>{t.session.signedOutBody}</CardDescription>
      </CardHeader>
      <SignedOutAction />
    </Card>
  );
}

export function RequireSession({
  screen,
  children,
}: {
  /** Pantalla que se protege. Sin sesión se muestra su título para que nunca falte el h1 */
  screen: ScreenKey;
  children: (session: ReadySession) => ReactNode;
}) {
  const session = useSession();
  const header = (
    <ScreenHeader title={t.screens[screen].title} description={t.screens[screen].description} />
  );
  if (session.status === 'loading') return <LoadingState />;
  if (session.status === 'signed-out') {
    return (
      <>
        {header}
        <SignedOutCard />
      </>
    );
  }
  if (session.status === 'demo-empty') {
    return (
      <>
        {header}
        <DemoEmptyCard />
      </>
    );
  }
  return <>{children(session)}</>;
}
