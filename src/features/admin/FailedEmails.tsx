// Los correos fallidos, dentro de Correos automáticos, junto a donde se lee cuántos fallaron. De cada uno sale el tipo,
// la fecha, los intentos, a quién iba (sin su dirección) y el último error. Volver a intentar lo regresa a la cola, pide
// confirmar porque es un correo que sale de verdad, y deja su renglón en la bitácora desde el servidor.
// Mientras el servidor no tenga la lista (migración 20270122000002) aquí no se pinta nada
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  loadFailedEmails,
  requeueFailedEmail,
  type FailedEmail,
  type FailedEmailsResult,
  type RequeueEmailResult,
} from '@/data/admin/failedEmails';
import { adminEngagementText } from '@/i18n/adminEngagement';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { askSecondFactor } from '../physician/secondFactor';
import { ConfirmPanel } from './CourseAdminShared';
import { formatDateTime } from './format';
import { requireCloud } from './useBankAdminQuery';

const text = adminEngagementText.failedList;
const kindNames = adminEngagementText.kinds;

const recipientText = (row: FailedEmail): string =>
  row.recipient === 'user'
    ? row.recipientAlias
      ? text.recipient.userNamed(row.recipientAlias)
      : text.recipient.user
    : text.recipient[row.recipient];

/** Cuántos se ven de entrada en Configuración. Los demás salen al pedirlos, para no empujar las pausas */
const FIRST = 4;

/** Plegada en el ENARM. En Configuración de pregrado va abierta, junto al interruptor, porque es lo que hay que atender */
function Frame({
  ref,
  plain,
  title,
  summary,
  children,
}: {
  ref: Ref<HTMLElement>;
  plain: boolean;
  title: string;
  summary: string;
  children: ReactNode;
}) {
  if (!plain) {
    return (
      <Disclosure title={title} summary={summary}>
        {children}
      </Disclosure>
    );
  }
  return (
    <section ref={ref} tabIndex={-1} aria-label={title} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="m-0 text-lg font-bold text-heading">{title}</h3>
        <span className="text-sm text-fg-muted">{summary}</span>
      </div>
      {children}
    </section>
  );
}

export function FailedEmails({
  onChanged,
  plain = false,
  arrival = null,
}: {
  onChanged: () => void;
  plain?: boolean;
  /** La llave de la visita que viene a ver esta lista, cuando lo de arriba ya llegó. Cada una lleva hasta aquí una sola vez */
  arrival?: string | null;
}) {
  const list = useRef<HTMLElement>(null);
  const arrived = useRef<string | null>(null);
  // Lo último que se leyó se queda a la vista mientras se vuelve a leer, para que la nota del reintento no se pierda
  const [result, setResult] = useState<FailedEmailsResult | null>(null);
  const [tick, setTick] = useState(0);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [all, setAll] = useState(!plain);

  useEffect(() => {
    let stopped = false;
    requireCloud()
      .then((cloud) => loadFailedEmails(cloud))
      .catch((): FailedEmailsResult => ({ ok: false, reason: 'failed' }))
      .then((next) => {
        if (!stopped) setResult(next);
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [tick]);
  const reload = () => {
    setTick((value) => value + 1);
  };

  useEffect(() => {
    const here = list.current;
    if (arrival === null || arrived.current === arrival || result === null || !here) return;
    arrived.current = arrival;
    if ('scrollIntoView' in here) here.scrollIntoView({ block: 'start' });
    here.focus({ preventScroll: true });
  }, [arrival, result]);

  const retry = async (row: FailedEmail) => {
    setBusy(true);
    setError(null);
    let result: RequeueEmailResult;
    try {
      result = await requeueFailedEmail(await requireCloud(), row.id);
    } catch {
      result = 'failed';
    }
    setBusy(false);
    if (result === 'requeued' || result === 'gone') {
      setAsking(null);
      setNote(result === 'requeued' ? text.requeued : text.gone);
      reload();
      onChanged();
      return;
    }
    if (result === 'forbidden') askSecondFactor();
    setError(text.errors[result]);
  };

  // Cargando, sin la función en el servidor o sin permiso, no hay nada que mostrar. Los conteos de arriba siguen ahí
  if (result === null) return null;
  if (!result.ok) {
    if (result.reason !== 'failed') return null;
    return (
      <Frame ref={list} plain={plain} title={text.title} summary={text.loadFailedSummary}>
        <p role="alert" className="m-0 text-sm text-danger">
          {text.loadFailed}
        </p>
        <div>
          <Button variant="secondary" size="sm" onClick={reload}>
            {text.retryLoad}
          </Button>
        </div>
      </Frame>
    );
  }
  const { rows, total } = result;
  const shown = all ? rows : rows.slice(0, FIRST);

  return (
    <Frame ref={list} plain={plain} title={text.title} summary={text.summary(total)}>
      {plain ? null : <p className="m-0 text-sm text-fg-muted">{text.caption}</p>}
      <p role="status" aria-live="polite" className="m-0 text-sm text-fg-muted empty:hidden">
        {note ?? ''}
      </p>
      {rows.length === 0 ? (
        <p className={plain ? 'm-0 text-sm text-fg-muted' : 'm-0 text-sm'}>{text.empty}</p>
      ) : null}
      <ul className="flex flex-col divide-y divide-line">
        {shown.map((row) => {
          const label = kindNames[row.kind] ?? adminEngagementText.otherKind;
          return (
            <li key={row.id} className="flex flex-col gap-2 py-3 text-sm first:pt-0 last:pb-0">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex flex-col gap-1">
                  <p className="m-0 flex flex-wrap items-center gap-2 font-medium">
                    {label}
                    {row.exhausted ? <Badge variant="warning">{text.exhausted}</Badge> : null}
                  </p>
                  <p className="m-0 text-fg-muted">
                    {text.meta(formatDateTime(row.createdAt), row.attempts, recipientText(row))}
                  </p>
                  <p className="m-0 break-words text-fg-muted">
                    {row.lastError ? text.lastError(row.lastError) : text.noError}
                  </p>
                </div>
                {asking === row.id ? null : (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy || asking !== null}
                    aria-label={text.retryLabel(label, formatDateTime(row.createdAt))}
                    onClick={() => {
                      setNote(null);
                      setError(null);
                      setAsking(row.id);
                    }}
                  >
                    {text.retry}
                  </Button>
                )}
              </div>
              {asking === row.id ? (
                <ConfirmPanel
                  title={text.confirmTitle}
                  body={text.confirmBody(label, recipientText(row))}
                  confirmLabel={text.confirm}
                  tone="primary"
                  busy={busy}
                  error={error}
                  onConfirm={() => {
                    void retry(row);
                  }}
                  onCancel={() => {
                    setAsking(null);
                    setError(null);
                  }}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {plain && rows.length > FIRST ? (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          disabled={asking !== null}
          aria-expanded={all}
          onClick={() => {
            setAll(!all);
          }}
        >
          {all ? text.showLess : text.showAll(rows.length)}
        </Button>
      ) : null}
      {shown.length === rows.length && total > rows.length ? (
        <p className="m-0 text-sm text-fg-muted">{text.more(rows.length, total)}</p>
      ) : null}
    </Frame>
  );
}
