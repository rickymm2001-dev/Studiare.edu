// Piezas comunes de las pantallas del panel del instructor (D1). El aviso de falla con su reintento, el estado de la lectura y
// el estado de una materia, clase o cuestionario. La confirmación, la paginación, la tarjeta y la nota son las de D2
import type { ReactNode } from 'react';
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
        <Button
          variant="secondary"
          size="sm"
          className="pointer-coarse:min-h-touch"
          onClick={onRetry}
        >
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
