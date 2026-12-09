// Piezas que comparten las pantallas de la tienda y de Mis cursos
import { Link } from 'react-router';
import { longDate } from '@/features/billing/planState';
import { contentLaneText } from '@/i18n/lanes/content';
import { t } from '@/i18n/es-MX';
import { Badge } from '@/ui/components/badge';
import { ErrorState } from '@/ui/states/states';
import { Button } from '@/ui/components/button';
import { storePath } from './paths';

const store = contentLaneText.store;
export function OwnedBadge({ endsAt }: { endsAt: string }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge variant="success">{store.owned}</Badge>
      <span className="text-sm text-fg-muted">{store.ownedUntil(longDate(endsAt))}</span>
    </span>
  );
}

export function PriceLine({ priceMxn }: { priceMxn: number | null }) {
  return (
    <p className="text-sm font-semibold text-fg">
      {priceMxn === null ? store.notForSale : t.billing.price(priceMxn)}
    </p>
  );
}

export function LoadFailed({
  title,
  body,
  onRetry,
}: {
  title: string;
  body: string;
  onRetry: () => void;
}) {
  return <ErrorState title={title} description={body} onRetry={onRetry} />;
}

export function BackToStore({ label = contentLaneText.subject.backToStore }: { label?: string }) {
  return (
    <Button asChild variant="secondary" className="self-start">
      <Link to={storePath}>{label}</Link>
    </Button>
  );
}
