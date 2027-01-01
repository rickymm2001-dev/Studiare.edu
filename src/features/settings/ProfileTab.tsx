// Pestaña Perfil de Configuración en pregrado. A la izquierda tus datos y tu carga diaria, y a la derecha el acceso, las
// facturas y la sesión. Son las mismas tarjetas de siempre en dos columnas, sin cambiar lo que hacen
import { SlidersHorizontal } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router';
import { useCloud } from '@/app/cloudState';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardTitle } from '@/ui/components/card';
import { scrollToElement } from '@/ui/scroll';
import { LoadingState } from '@/ui/states/states';
import { AccessSettingsCard } from '../access/AccessSettingsCard';
import { AccountDataCard } from '../profile/AccountDataCard';
import { InvoiceRequestCard } from '../profile/InvoiceRequestCard';
import { SessionCard } from '../profile/SessionCard';
import { reviewSettingsLinkState, reviewSettingsPath } from '../review/settings/panelParam';
import type { ReadySession } from '../shared/RequireSession';
import { useAccount } from '../shared/useAccount';
import { TabColumns } from './TabColumns';

export function ProfileTab({
  session,
  card,
}: {
  session: ReadySession;
  /** La tarjeta que pide el ancla, Facturas o Carga diaria. La vista se recorre hasta ella */
  card: string | null;
}) {
  const account = useAccount(session.user.id);
  // Los pagos viven en la nube, así que Facturas solo aparece con la cuenta conectada (B10)
  const authId = useCloud((store) =>
    store.state.status === 'linked' ? store.state.identity.authId : null,
  );
  const ready = account !== undefined;
  // Facturas entra cuando se conecta la cuenta, a veces después que lo demás, así que se vuelve a buscar
  const hasInvoices = authId !== null;
  useEffect(() => {
    if (!ready || !card) return;
    // Una vuelta después, para ir cuando el marco ya movió el foco al título de la pantalla
    const timer = setTimeout(() => {
      scrollToElement(document.getElementById(card));
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [ready, hasInvoices, card]);
  if (!ready) return <LoadingState />;
  return (
    <TabColumns
      main={
        <>
          <AccountDataCard session={session} account={account} />
          <DailyLoadRow session={session} />
        </>
      }
      aside={
        <>
          <AccessSettingsCard />
          {authId ? (
            <InvoiceRequestCard authId={authId} accountEmail={account?.email ?? null} />
          ) : null}
          <SessionCard session={session} />
        </>
      }
    />
  );
}

/** Carga diaria en un renglón. Solo lee los límites, que se cambian en Ajustes del repaso */
function DailyLoadRow({ session }: { session: ReadySession }) {
  const { newCardsPerDay, reviewsPerDay, unlimitedNewCards } = session.settings;
  const text = t.settingsPage.reviewSettings;
  return (
    <Card
      id="carga"
      aria-labelledby="carga-titulo"
      className="flex scroll-mt-24 flex-wrap items-center justify-between gap-3"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <CardTitle id="carga-titulo">{t.dailyLoad.title}</CardTitle>
        <CardDescription>
          {unlimitedNewCards
            ? text.limitsUnlimited(reviewsPerDay)
            : text.limits(newCardsPerDay, reviewsPerDay)}
        </CardDescription>
      </div>
      <Button asChild variant="tint" size="sm" className="max-lg:min-h-touch">
        <Link to={reviewSettingsPath()} state={reviewSettingsLinkState}>
          <SlidersHorizontal aria-hidden />
          {text.change}
        </Link>
      </Button>
    </Card>
  );
}
