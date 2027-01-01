// Piezas que comparten las pantallas de la tienda, del catálogo y de Mis cursos
import { ArrowLeft, Check } from 'lucide-react';
import { Link } from 'react-router';
import { longDate } from '@/features/billing/planState';
import { contentLaneText } from '@/i18n/lanes/content';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { ErrorState } from '@/ui/states/states';
import { Button } from '@/ui/components/button';
import { catalogPath, myCoursesPath, storePath } from './paths';

const store = contentLaneText.store;

/**
 * Ir a Mis cursos. Acompaña a todo aviso de que el alumno ya tiene lo que mira (Ya es tuyo, Ya lo tienes, Ya tienes
 * acceso), en el catálogo, la ficha, el carrito y el panel de compra, para que sepa dónde abrirlo. Dentro de un aviso
 * de color se pasa text-inherit y toma el color del aviso
 */
export function MyCoursesLink({ className }: { className?: string }) {
  return (
    <Link
      to={myCoursesPath}
      data-my-courses-link=""
      className={cn('font-semibold text-primary-ink underline underline-offset-4', className)}
    >
      {store.goToMyCourses}
    </Link>
  );
}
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

/** El precio grande de una tarjeta de la tienda, con lo que compra arriba (Materia completa, Bloque completo) */
export function PriceTag({ label, priceMxn }: { label: string; priceMxn: number | null }) {
  if (priceMxn === null) return <PriceLine priceMxn={null} />;
  return (
    <p className="m-0 flex flex-col">
      <span className="text-xs font-semibold text-fg-muted">{label}</span>
      <span className="font-display text-2xl font-extrabold tracking-tight text-primary-ink">
        {t.billing.price(priceMxn)}
      </span>
    </p>
  );
}

/** Una lista corta con palomitas, para los datos de la compra */
export function CheckList({ label, items }: { label: string; items: readonly string[] }) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-2.5 p-0 text-sm text-fg">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2.5">
          <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-ink" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Lo que trae cualquier compra, junto al panel de compra, con el plazo de lo que se vende ahí */
export function PurchaseIncludes({ accessMonths }: { accessMonths: number | null }) {
  return (
    <section
      aria-labelledby="con-tu-compra"
      className="flex flex-col gap-3 rounded-lg border border-line bg-panel/60 p-5"
    >
      <h2 id="con-tu-compra" className="m-0 text-base font-bold text-fg">
        {store.includesTitle}
      </h2>
      <CheckList label={store.includesTitle} items={store.includes(accessMonths)} />
    </section>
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

/** Regresa a la tienda sin usar el navegador, desde el carrito y el perfil de un instructor */
export function StoreBackLink({ className }: { className?: string }) {
  return (
    <Link
      to={catalogPath}
      className={cn(
        '-ml-1 inline-flex min-h-touch items-center gap-1.5 rounded-sm px-1 text-sm font-semibold text-primary-ink hover:underline lg:min-h-8',
        className,
      )}
    >
      <ArrowLeft aria-hidden className="size-4" />
      {contentLaneText.subject.backToStore}
    </Link>
  );
}
