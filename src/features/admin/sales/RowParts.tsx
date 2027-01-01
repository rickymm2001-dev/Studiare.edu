// Lo que comparten los renglones de Ventas y de la Bitácora. El nombre es el botón que abre el cajón, y tocar cualquier otra
// parte del renglón hace lo mismo (onOpen de DataTable). En el teléfono el botón se estira sobre todo el renglón
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';

export function RowOpener({
  id,
  label,
  stretched = false,
  dialog = true,
  onOpen,
  children,
}: {
  id: string;
  label: string;
  /** Cubre todo el renglón. Su contenedor va en relative */
  stretched?: boolean;
  /** false cuando no abre un cajón sino que lleva a otra parte */
  dialog?: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-row={id}
      aria-haspopup={dialog ? 'dialog' : undefined}
      aria-label={label}
      onClick={onOpen}
      className={cn(
        'min-h-6 cursor-pointer text-left font-semibold break-words text-fg underline-offset-4 hover:text-primary-ink hover:underline',
        stretched && 'after:absolute after:inset-0',
      )}
    >
      {children}
    </button>
  );
}

/** Un renglón del teléfono en dos líneas. Qué es y cuánto, y abajo de quién, cuándo y cómo va */
export function PhoneRow({
  title,
  amount,
  meta,
  status,
}: {
  title: ReactNode;
  amount?: ReactNode;
  meta: ReactNode;
  status?: ReactNode;
}) {
  return (
    <span className="relative flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0">{title}</span>
        {amount ? <span className="shrink-0 font-semibold tabular-nums">{amount}</span> : null}
      </span>
      <span className="flex items-center justify-between gap-3 text-sm font-normal text-fg-muted">
        <span className="min-w-0 truncate">{meta}</span>
        {status ? <span className="shrink-0">{status}</span> : null}
      </span>
    </span>
  );
}

/** Dos líneas en una celda. Lo que se busca arriba y lo que lo acompaña abajo, en gris */
export function TwoLines({ top, below }: { top: ReactNode; below: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-fg">{top}</span>
      <span className="text-sm text-fg-muted">{below}</span>
    </span>
  );
}
