// La tarjeta compacta de Resumen. El título, su enlace a la derecha y lo que se leyó, con su carga, su falla con Reintentar
// y su aviso de servidor pendiente. Recibe la lectura ya hecha, porque dos tarjetas pueden usar la misma
import { ChevronRight } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Muted } from '@/features/shared/panels/HomeCard';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { SURFACE } from './surface';
import type { Reading } from './useReading';

const text = panelFrameText.card;

export function SummaryCard<T>({
  title,
  badge,
  note,
  link,
  controls,
  reading,
  className,
  card,
  children,
}: {
  title: string;
  /** Junto al título, como una cuenta */
  badge?: ReactNode;
  /** De cuándo son los datos o qué cuentan, si el título no lo dice */
  note?: string | undefined;
  link?: { to: string; label: string; fullLabel: string } | undefined;
  /** Lo que cambia la tarjeta, como elegir qué muestra la gráfica */
  controls?: ReactNode;
  reading: Reading<T>;
  className?: string;
  /** Su nombre para medirla (useBalance) */
  card?: string;
  children: (value: T) => ReactNode;
}) {
  const id = useId();
  const { state, retry } = reading;
  return (
    <section
      data-card={card}
      aria-labelledby={id}
      className={cn(SURFACE, 'flex flex-col gap-3', className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        {/* Lo que cambia la tarjeta es ancho. Si no cabe junto al título baja a su propio renglón, en lugar de encimarse */}
        <div className={cn('flex min-w-0 flex-1 flex-col gap-0.5', controls && 'basis-64')}>
          <div className="flex items-center gap-2">
            <h2 id={id} className="m-0 text-lg font-bold text-fg">
              {title}
            </h2>
            {badge}
          </div>
          {note ? <Muted>{note}</Muted> : null}
        </div>
        {controls}
        {link ? (
          <Link
            to={link.to}
            aria-label={link.fullLabel}
            className="-my-3 inline-flex min-h-touch shrink-0 items-center gap-1 text-sm font-semibold text-primary-ink underline-offset-4 hover:underline"
          >
            {link.label}
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        ) : null}
      </div>
      {state.status === 'loading' ? <LoadingState label={text.loading(title)} /> : null}
      {state.status === 'missing' ? <Muted>{text.missing}</Muted> : null}
      {state.status === 'failed' ? <ReadFailure title={title} onRetry={retry} /> : null}
      {state.status === 'ready' ? children(state.value) : null}
    </section>
  );
}

export function ReadFailure({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="m-0 text-sm text-danger">{text.failed}</p>
      <Button
        variant="secondary"
        size="sm"
        className="max-lg:min-h-touch"
        aria-label={text.retryFor(title)}
        onClick={onRetry}
      >
        {text.retry}
      </Button>
    </div>
  );
}
