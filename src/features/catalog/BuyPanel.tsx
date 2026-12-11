// Lo que se muestra para comprar un producto en el catálogo. Con sesión es el panel de compra de siempre
// (PurchasePanel, sin tocarlo). Sin sesión, PurchasePanel solo respondería Inicia sesión para comprar después de
// pulsar, así que aquí se ofrece crear la cuenta o entrar, y al terminar se regresa a la ficha (state.from)
import { Link } from 'react-router';
import { PurchasePanel, type PurchasePanelProps } from '@/features/purchase/PurchasePanel';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { CoursePrice } from './CourseCard';

import { useSignedOut } from './useSignedOut';

const text = t.lanes.catalog.detail.sidebar;

export function SignInToBuy({ returnTo, priceMxn }: { returnTo: string; priceMxn: number | null }) {
  const paths = t.lanes.access.paths;
  return (
    <section
      aria-label={text.signInTitle}
      className="flex flex-col gap-3 rounded-[10px] border border-line bg-surface p-4"
    >
      <p className="m-0 flex flex-col gap-1">
        <span className="text-xs font-semibold text-fg-muted">{text.priceLabel}</span>
        <CoursePrice priceMxn={priceMxn} className="text-3xl" />
      </p>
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
  if (signedOut) return <SignInToBuy returnTo={returnTo} priceMxn={panel.priceMxn} />;
  // El precio del curso sale una sola vez en la barra lateral, y es el que ya pinta PurchasePanel arriba del selector
  // de pago. Aquí solo se agranda con CSS del envoltorio (PurchasePanel no se toca). Si algún día cambia su marcado,
  // el precio sigue saliendo una sola vez, solo que con su tamaño normal
  return (
    <div
      data-buy-panel
      className="[&_section>p.flex-col>span:first-child]:text-xs [&_section>p.flex-col>span:last-child]:font-display [&_section>p.flex-col>span:last-child]:text-3xl [&_section>p.flex-col>span:last-child]:font-extrabold [&_section>p.flex-col>span:last-child]:tracking-tight [&_section>p.flex-col>span:last-child]:text-heading [&_section>p.flex-col>span:last-child]:tabular-nums"
    >
      <PurchasePanel {...panel} />
    </div>
  );
}
