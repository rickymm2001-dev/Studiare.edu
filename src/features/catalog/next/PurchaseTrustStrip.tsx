// La franja al pie de la tienda. Dice que el pago es seguro y cuándo llega el acceso, con las marcas de los medios de
// pago que de verdad están prendidos (banderas courseMercadoPago y courseWallets), y abajo, con sesión, el renglón para invitar. No
// promete acceso inmediato, porque un pago en efectivo tarda en confirmarse
import { CircleCheck, ShieldCheck } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useCloud } from '@/app/cloudState';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { LoadReferralSummary } from '@/features/invite/useReferralSummary';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { MercadoPagoMark, WalletMarks } from '@/ui/components/payment-marks';

const text = courseCatalogLaneText.trust;

const InviteNudge = lazy(async () => ({
  default: (await import('@/features/invite/InviteNudge')).InviteNudge,
}));

export interface PurchaseTrustStripProps {
  /** Se pasan en pruebas. Por omisión leen sus banderas */
  mercadoPago?: boolean;
  wallets?: boolean;
  invite?: boolean;
  /** Las cifras de la invitación. Por omisión se leen de la cuenta */
  loadSummary?: LoadReferralSummary;
}

export function PurchaseTrustStrip({
  mercadoPago = isFeatureEnabled('courseMercadoPago'),
  wallets = isFeatureEnabled('courseWallets'),
  invite = isFeatureEnabled('referralRewards'),
  loadSummary,
}: PurchaseTrustStripProps) {
  // Solo quien tiene cuenta puede invitar. A una visita no se le baja ese código
  const linked = useCloud((store) => store.state.status === 'linked');
  return (
    <div className="mt-8 flex min-w-0 flex-col gap-4">
      <section
        aria-label={text.label}
        data-trust-strip=""
        className="flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-line pt-5 text-sm font-semibold text-fg"
      >
        <p className="m-0 inline-flex items-center gap-2">
          <ShieldCheck aria-hidden className="size-5 shrink-0 text-primary-ink" />
          {text.secure}
        </p>
        <p className="m-0 inline-flex items-center gap-2">
          <CircleCheck aria-hidden className="size-5 shrink-0 text-primary-ink" />
          {text.access}
        </p>
        {mercadoPago || wallets ? (
          <div
            role="group"
            aria-label={text.methods}
            data-payment-methods=""
            className="flex flex-wrap items-center gap-4 lg:ml-auto"
          >
            {/* El símbolo solo no se reconoce tanto como las otras dos, que ya dicen su nombre */}
            {mercadoPago ? (
              <span className="inline-flex items-center gap-1.5">
                <MercadoPagoMark />
                <span aria-hidden>{commerceLaneText.purchase.methods.mercadopago.label}</span>
              </span>
            ) : null}
            {wallets ? <WalletMarks /> : null}
          </div>
        ) : null}
      </section>
      {invite && linked ? (
        <Suspense fallback={null}>
          <InviteNudge variant="line" {...(loadSummary ? { loadSummary } : {})} />
        </Suspense>
      ) : null}
    </div>
  );
}
