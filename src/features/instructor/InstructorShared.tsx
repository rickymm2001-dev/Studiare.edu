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

/** Carga, falla o contenido */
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
  return <>{children(state.value)}</>;
}

export function StatusBadge({ status }: { status: ContentStatus }) {
  return (
    <Badge variant={status === 'published' ? 'success' : status === 'hidden' ? 'warning' : 'neutral'}>
      {text.statuses[status]}
    </Badge>
  );
}

/** Publicar o esconder y borrar un borrador con confirmación. El estado nuevo y el borrado los hace quien lo usa */
export function StatusActions({
  what,
  status,
  busy,
  onSetStatus,
  onDelete,
}: {
  what: string;
  status: ContentStatus;
  busy: boolean;
  onSetStatus: (status: 'published' | 'hidden') => void;
  onDelete: () => Promise<string | null>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {status === 'published' ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-label={text.hideFor(what)}
            onClick={() => {
              onSetStatus('hidden');
            }}
          >
            {text.hide}
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-label={text.publishFor(what)}
            onClick={() => {
              onSetStatus('published');
            }}
          >
            {text.publish}
          </Button>
        )}
        {status === 'draft' ? (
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
            {text.delete}
          </Button>
        ) : null}
      </div>
      {confirming ? (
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
