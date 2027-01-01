// La caja de Inicio y su aviso de falla. Una sola línea fina alrededor, con su título y de cuándo son los datos
import { useId, type ReactNode } from 'react';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';

const text = panelFrameText.card;

export function HomeBlock({
  title,
  period,
  tint = false,
  className,
  children,
}: {
  title: string;
  period?: string;
  /** En azul claro plano, para lo que más se mira */
  tint?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-lg p-4 sm:p-5',
        tint ? 'bg-primary-soft' : 'border border-line bg-surface',
        className,
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id={id} className="m-0 text-xl font-bold text-fg">
          {title}
        </h2>
        {period ? <p className="m-0 text-sm text-fg-muted">{period}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Una parte que no se pudo leer. Las demás siguen */
export function ReadingFailed({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="m-0 text-sm text-danger">{text.failed}</p>
      <Button
        variant="secondary"
        size="sm"
        className="pointer-coarse:min-h-touch"
        aria-label={text.retryFor(title)}
        onClick={onRetry}
      >
        {text.retry}
      </Button>
    </div>
  );
}
