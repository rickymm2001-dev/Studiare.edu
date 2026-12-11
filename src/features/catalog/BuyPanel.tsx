// Lo que se muestra para comprar un producto en el catálogo. Con sesión es el panel de compra de siempre
// (PurchasePanel, sin tocarlo). Sin sesión, PurchasePanel solo respondería Inicia sesión para comprar después de
// pulsar, así que aquí se ofrece crear la cuenta o entrar, y al terminar se regresa a la ficha (state.from)
import { Link } from 'react-router';
import { PurchasePanel, type PurchasePanelProps } from '@/features/purchase/PurchasePanel';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';

import { useSignedOut } from './useSignedOut';

const text = t.lanes.catalog.detail.sidebar;

export function SignInToBuy({ returnTo }: { returnTo: string }) {
  const paths = t.lanes.access.paths;
  return (
    <section
      aria-label={text.signInTitle}
      className="flex flex-col gap-3 rounded-[10px] border border-line bg-surface p-4"
    >
      <h2 className="m-0 text-lg font-bold text-fg">{text.signInTitle}</h2>
      <p className="m-0 text-sm text-fg-muted">{text.signInBody}</p>
      <Button asChild>
        <Link to={paths.signUp} state={{ from: returnTo }}>
          {text.signUp}
        </Link>
      </Button>
      <Button asChild variant="secondary">
        <Link to={paths.signIn} state={{ from: returnTo }}>
          {text.signIn}
        </Link>
      </Button>
    </section>
  );
}

/** Lo único de PurchasePanel que se sobrescribe, para probar sin red */
export type PurchaseOverrides = Partial<Pick<PurchasePanelProps, 'start' | 'redirect' | 'demo'>>;

export type BuyPanelProps = PurchasePanelProps & {
  /** La ficha a la que se regresa después de crear la cuenta o entrar */
  returnTo: string;
};

export function BuyPanel({ returnTo, ...panel }: BuyPanelProps) {
  const signedOut = useSignedOut();
  return signedOut ? <SignInToBuy returnTo={returnTo} /> : <PurchasePanel {...panel} />;
}
