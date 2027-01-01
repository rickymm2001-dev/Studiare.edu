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

/** Un campo en la barra de filtros, con el alto y la redondez de los botones y los filtros de al lado */
export const toolbarField =
  '[&_input]:min-h-touch [&_input]:rounded-full [&_select]:min-h-touch [&_select]:rounded-full';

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

/** Ámbar es solo lo que espera a alguien, igual que en Precios y en Por aprobar de Administración */
const BADGES = {
  draft: 'neutral',
  pending: 'warning',
  published: 'success',
  hidden: 'neutral',
} as const satisfies Record<ContentStatus, string>;

export function StatusBadge({
  status,
  masculine = false,
}: {
  status: ContentStatus;
  /** Un curso o un cuestionario. Sin esto concuerda con una unidad o una clase */
  masculine?: boolean;
}) {
  const names = masculine ? text.statusesMasculine : text.statuses;
  return <Badge variant={BADGES[status]}>{names[status]}</Badge>;
}

/**
 * Publicar o esconder, y borrar con confirmación lo que nunca se ha publicado. El estado nuevo y el borrado los hace quien
 * lo usa. only deja uno de los dos, para que en un renglón quede a la vista publicar y borrar viva adentro. Con
 * needsApproval un borrador se envía a aprobación en lugar de publicarse, y lo que ya se envió espera. Con onWithdraw,
 * lo que espera se puede retirar y vuelve a borrador. Con confirmHide, esconder algo publicado pregunta antes, porque
 * lo saca de la venta
 */
export function StatusActions({
  what,
  noun = '',
  status,
  busy,
  only,
  needsApproval = false,
  confirmHide,
  onSetStatus,
  onWithdraw,
  onDelete,
}: {
  what: string;
  /** Qué es, con su artículo, para que el botón diga «Publicar el cuestionario» y no solo «Publicar» */
  noun?: string;
  status: ContentStatus;
  busy: boolean;
  only?: 'status' | 'delete';
  /** Cursos, unidades y clases de un instructor. Los cuestionarios y lo que publica el admin no esperan a nadie */
  needsApproval?: boolean;
  /** Título y texto de la confirmación antes de esconder. Sin esto se esconde al primer clic */
  confirmHide?: { title: string; body: string } | undefined;
  onSetStatus?: (status: 'published' | 'hidden') => void;
  /** Retira de aprobación lo que espera. Sin esto, lo pendiente no ofrece nada */
  onWithdraw?: (() => void) | undefined;
  onDelete?: () => Promise<string | null>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [hiding, setHiding] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = (action: string) => (noun === '' ? action : `${action} ${noun}`);
  const submits = needsApproval && status === 'draft';
  const waits = needsApproval && status === 'pending';
  const canDelete = only !== 'status' && (status === 'draft' || status === 'pending');
  // Lo que espera aprobación no se vuelve a enviar. Se puede retirar si quien lo usa lo permite
  const withdraws = waits && only !== 'delete' && onWithdraw !== undefined;
  // Lo que ya se publicó no se borra, así que no hay nada que mostrar
  if (!canDelete && (only === 'delete' || (waits && !withdraws))) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {withdraws ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-label={text.withdrawFor(what)}
            onClick={onWithdraw}
          >
            {noun === '' ? text.withdraw : text.withdrawNoun(noun)}
          </Button>
        ) : only === 'delete' || waits ? null : status === 'published' ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-label={text.hideFor(what)}
            onClick={() => {
              if (confirmHide) setHiding(true);
              else onSetStatus?.('hidden');
            }}
          >
            {label(text.hide)}
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-label={submits ? text.submitFor(what) : text.publishFor(what)}
            onClick={() => {
              onSetStatus?.('published');
            }}
          >
            {!submits ? label(text.publish) : noun === '' ? text.submit : text.submitNoun(noun)}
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
      {hiding && confirmHide && status === 'published' ? (
        <ConfirmPanel
          title={confirmHide.title}
          body={confirmHide.body}
          confirmLabel={text.hideConfirm}
          busy={busy}
          onCancel={() => {
            setHiding(false);
          }}
          onConfirm={() => {
            setHiding(false);
            onSetStatus?.('hidden');
          }}
        />
      ) : null}
      {confirming && onDelete ? (
        <ConfirmPanel
          title={status === 'pending' ? text.deletePendingTitle : text.deleteConfirmTitle}
          body={text.deleteConfirmBody(what)}
          confirmLabel={text.deleteConfirm}
          // busy de afuera también frena el sí. En una clase es un video a media subida, que borrarla cortaría
          busy={working || busy}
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
