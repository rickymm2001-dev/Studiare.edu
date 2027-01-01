// Piezas comunes de las pantallas del panel de cursos (D2). Cargar con estado, el aviso de falla con su
// reintento, la confirmación antes de una acción que no se deshace y la paginación
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { useCardNesting } from '@/ui/components/cardNesting';
import { failureText, text, type Failure } from './courseAdminState';

/** El aviso de una falla con Intentar de nuevo. Lo lee el lector de pantalla al aparecer */
export function FailureNotice({
  failure,
  onRetry,
}: {
  failure: Failure;
  onRetry?: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-col items-start gap-2">
      <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
        {failureText(failure)}
      </p>
      {onRetry ? (
        <Button variant="secondary" size="sm" className="max-lg:min-h-touch" onClick={onRetry}>
          {text.retry}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Confirmación antes de una acción que no se deshace. Se queda en la página, toma el foco al abrirse, lo devuelve al cerrarse y se cierra
 * con Cancelar o con Escape. El cuerpo puede llevar un campo, como el motivo
 */
export function ConfirmPanel({
  title,
  body,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onCancel,
  children,
  tone = 'danger',
  cancelLabel = text.cancel,
  confirmDisabled = false,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  busy: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
  tone?: 'danger' | 'primary';
  cancelLabel?: string;
  /** Mientras falte algo por llenar */
  confirmDisabled?: boolean;
}) {
  const titleId = useId();
  const bodyId = useId();
  const box = useRef<HTMLDivElement>(null);
  // Al abrirse toma el foco, y al cerrarse lo devuelve a donde estaba (casi siempre el botón que la abrió),
  // para que quien navega con teclado o lector de pantalla no vuelva al inicio de la página
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    return () => {
      const lost = document.activeElement === null || document.activeElement === document.body;
      if (lost && before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
      className="flex flex-col gap-3 rounded-lg border-[1.5px] border-line-strong bg-panel p-4"
    >
      <h3 id={titleId} className="text-base font-bold">
        {title}
      </h3>
      <p id={bodyId} className="text-sm text-fg-muted">
        {body}
      </p>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant={tone} size="sm" disabled={busy || confirmDisabled} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}

/** Anterior y Siguiente con la página. No se pinta con una sola página */
export function Pager({
  page,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav aria-label={text.pageOf(page + 1, pages)} className="flex items-center gap-3">
      <Button
        variant="secondary"
        size="sm"
        disabled={page === 0}
        onClick={() => {
          onPage(page - 1);
        }}
      >
        {text.previous}
      </Button>
      <span className="text-sm text-fg-muted" aria-live="polite">
        {text.pageOf(page + 1, pages)}
      </span>
      <Button
        variant="secondary"
        size="sm"
        disabled={page + 1 >= pages}
        onClick={() => {
          onPage(page + 1);
        }}
      >
        {text.next}
      </Button>
    </nav>
  );
}

/**
 * Una tarjeta con título y un id para etiquetarla. Dentro de un panel que ya lleva ese título no lo repite, y el
 * nombre queda para el lector de pantalla
 */
export function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const id = useId();
  const repeated = useCardNesting()?.title === title;
  return (
    <Card
      {...(repeated ? { 'aria-label': title } : { 'aria-labelledby': id })}
      className="flex flex-col gap-3"
      lift={false}
    >
      {repeated && !description ? null : (
        <div className="flex flex-col gap-1">
          {repeated ? null : <CardTitle id={id}>{title}</CardTitle>}
          {description ? <p className="text-sm text-fg-muted">{description}</p> : null}
        </div>
      )}
      {children}
    </Card>
  );
}

export function ActionNote({ note }: { note: { kind: 'ok' | 'error'; text: string } | null }) {
  if (!note) return <p role="status" className="sr-only" />;
  return note.kind === 'ok' ? (
    <p role="status" className="rounded-lg bg-success-soft p-3 text-sm text-success">
      {note.text}
    </p>
  ) : (
    <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
      {note.text}
    </p>
  );
}
