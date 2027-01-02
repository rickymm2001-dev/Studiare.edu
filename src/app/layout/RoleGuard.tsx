// Guarda de rol de los paneles. El rol sale de la cuenta que la nube comprobó, o del selector de la pantalla 26 sin nube.
// Solo decide qué se pinta. Quién puede leer o cambiar algo lo revisa la base en cada función (17, R2).
// Sin sesión no se niega el permiso, porque todavía no se sabe de quién es la cuenta. Se invita a entrar, con el mismo
// aviso que el resto de la app, y se regresa a la misma dirección
import type { ReactNode } from 'react';
import type { Role } from '@/data/schemas/common';
import { SignedOutCard } from '@/features/shared/RequireSession';
import { t } from '@/i18n/es-MX';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { useCloud } from '../cloudState';
import { usePreferences } from '../preferences';
import { ScreenHeader } from './ScreenHeader';

const TITLES = {
  physician: t.access.physicianTitle,
  admin: t.access.adminTitle,
  instructor: t.access.instructorTitle,
} as const;

export function RoleGuard({
  allow,
  area,
  children,
}: {
  allow: readonly Role[];
  area: keyof typeof TITLES;
  children: ReactNode;
}) {
  const role = usePreferences((state) => state.role);
  // En la demostración nadie comprueba la sesión, así que ahí no se espera ni se pide entrar
  const real = usePreferences((state) => state.database === 'real');
  const hasSession = usePreferences((state) => state.sessionUserId !== null);
  const cloud = useCloud((store) => store.state.status);
  if (allow.includes(role)) return children;
  if (real && cloud === 'checking') return <LoadingState />;
  // Con error la nube no contestó, y quien no tiene una sesión guardada aquí tampoco ha entrado. Sin nube (off) no hay
  // cuenta a la que entrar
  const signedOut = real && !hasSession && (cloud === 'signed-out' || cloud === 'error');
  return (
    <>
      <ScreenHeader title={TITLES[area]} />
      {signedOut ? (
        <SignedOutCard />
      ) : (
        <EmptyState
          title={t.roles.current(t.roles.names[role])}
          description={t.access.description}
        />
      )}
    </>
  );
}
