// Tarjeta de borde muy redondo de la lámina 9 (28 de diciembre de 2026). Un círculo de tinte cielo con su icono, el
// título, una línea abajo y sus botones a la derecha. La usan Inicio y Recomendados para ti. Sin borde (plain) es la
// pareja de Tus mazos y Tus apuntes
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';

export function PillCard({
  id,
  title,
  icon,
  line,
  actions,
  plain = false,
  as: Tag = 'section',
  className,
  children,
}: {
  /** Para nombrar la tarjeta con su título */
  id: string;
  title: ReactNode;
  icon: ReactNode;
  line?: ReactNode;
  actions?: ReactNode;
  plain?: boolean;
  /** article dentro de una lista, para no sumar una región por cada renglón */
  as?: 'section' | 'article';
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Tag
      aria-labelledby={id}
      className={cn(
        'flex min-w-0 flex-col gap-4',
        plain
          ? ''
          : 'rounded-[1.6rem] border border-line bg-surface p-4 lg:rounded-[2.5rem] lg:px-5 lg:py-[1.0625rem]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-heading [&_svg]:size-5"
        >
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 basis-32 flex-col gap-0.5">
          <h3 id={id} className="m-0 text-base leading-snug font-extrabold tracking-tight text-fg">
            {title}
          </h3>
          {line ? <p className="m-0 text-xs text-fg-muted">{line}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </Tag>
  );
}
