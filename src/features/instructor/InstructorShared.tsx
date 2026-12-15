// Piezas comunes de las pantallas del panel del instructor (D1). El aviso de falla con su reintento, el estado de
// la lectura, el botón de acción con confirmación y el estado de una materia, clase o cuestionario. La confirmación,
// la paginación, la tarjeta y la nota son las de D2
import { useState, type ReactNode } from 'react';
import { ActionNote, ConfirmPanel, Pager, Panel } from '@/features/admin/CourseAdminShared';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { failureText, text, type Failure, type LoadState } from './instructorState';
import type { ContentStatus } from '@/data/instructor/schemas';

export { ActionNote, ConfirmPanel, Pager, Panel };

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
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {text.retry}
        </Button>
      ) : null}
    </div>
  );
}

/** Carga, falla o contenido. Si al volver a leer falló, lo dice arriba y deja lo que ya estaba */
export function Loaded<T>({
  state,
  reload,
  label,
  children,
}: {
  state: LoadState<T>;
  reload: () => void;
  label: string;
  children: (value: T) => ReactNode;
}) {
  if (state.status === 'loading') return <LoadingState label={label} />;
  if (state.status === 'failed') return <FailureNotice failure={state.failure} onRetry={reload} />;
  return (
    <>
      {state.stale ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">{text.stale}</p>
          <FailureNotice failure={state.stale} onRetry={reload} />
        </div>
      ) : null}
      {children(state.value)}
    </>
  );
}

export function StatusBadge({
  status,
  masculine = false,
}: {
  status: ContentStatus;
  /** Un curso o un cuestionario. Sin esto concuerda con una unidad o una clase */
  masculine?: boolean;
}) {
  const names = masculine ? text.statusesMasculine : text.statuses;
  return (
    <Badge
      variant={status === 'published' ? 'success' : status === 'hidden' ? 'warning' : 'neutral'}
    >
      {names[status]}
    </Badge>
  );
}

/**
 * Publicar o esconder, y borrar un borrador con confirmación. El estado nuevo y el borrado los hace quien lo usa. only
 * deja uno de los dos, para que en un renglón quede a la vista publicar y borrar viva adentro
 */
export function StatusActions({
  what,
  noun = '',
  status,
  busy,
  only,
  onSetStatus,
  onDelete,
}: {
  what: string;
  /** Qué es, con su artículo, para que el botón diga «Publicar el cuestionario» y no solo «Publicar» */
  noun?: string;
  status: ContentStatus;
  busy: boolean;
  only?: 'status' | 'delete';
  onSetStatus?: (status: 'published' | 'hidden') => void;
  onDelete?: () => Promise<string | null>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = (action: string) => (noun === '' ? action : `${action} ${noun}`);
  const canDelete = only !== 'status' && status === 'draft';
  // Lo que ya se publicó no se borra, así que ahí no hay nada que mostrar
  if (only === 'delete' && !canDelete) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {only === 'delete' ? null : status === 'published' ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-label={text.hideFor(what)}
            onClick={() => {
              onSetStatus?.('hidden');
            }}
          >
            {label(text.hide)}
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-label={text.publishFor(what)}
            onClick={() => {
              onSetStatus?.('published');
            }}
          >
            {label(text.publish)}
          </Button>
        )}
        {canDelete ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            aria-label={text.deleteFor(what)}
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
          >
            {label(text.delete)}
          </Button>
        ) : null}
      </div>
      {confirming && onDelete ? (
        <ConfirmPanel
          title={text.deleteConfirmTitle}
          body={text.deleteConfirmBody(what)}
          confirmLabel={text.deleteConfirm}
          busy={working}
          error={error}
          onCancel={() => {
            setConfirming(false);
          }}
          onConfirm={() => {
            setWorking(true);
            void onDelete().then((message) => {
              setWorking(false);
              if (message === null) setConfirming(false);
              else setError(message);
            });
          }}
        />
      ) : null}
    </div>
  );
}

/** Subir y bajar en una lista ordenada */
export function MoveButtons({
  what,
  index,
  count,
  busy,
  onMove,
}: {
  what: string;
  index: number;
  count: number;
  busy: boolean;
  onMove: (by: -1 | 1) => void;
}) {
  return (
    <div className="flex gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={busy || index === 0}
        aria-label={text.moveUp(what)}
        onClick={() => {
          onMove(-1);
        }}
      >
        ↑
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={busy || index >= count - 1}
        aria-label={text.moveDown(what)}
        onClick={() => {
          onMove(1);
        }}
      >
        ↓
      </Button>
    </div>
  );
}
