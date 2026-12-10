// «Repetir comisión» de una compra pagada. Usa la misma acción del servidor que el aviso de comisión fallida
// (admin_retry_commission), así el admin no necesita copiar el id de ninguna orden. Repetirla es seguro, porque
// la base solo agrega lo que falta
import { useState } from 'react';
import { commissionsApi, type CommissionsApi } from '@/data/admin/commissions/api';
import { Button } from '@/ui/components/button';
import { failureOf, failureText, text } from './courseAdminState';

const copy = text.orders;

export function RetryCommission({
  orderId,
  label,
  commissions = commissionsApi,
}: {
  orderId: string;
  label: string;
  commissions?: CommissionsApi;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const retry = async () => {
    setBusy(true);
    const result = await commissions.retryCommission(orderId);
    setBusy(false);
    setNote(
      result.ok
        ? { kind: 'ok', text: copy.retried(result.value.rowsAdded) }
        : { kind: 'error', text: failureText(failureOf(result)) },
    );
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        aria-label={copy.retryFor(label)}
        onClick={() => void retry()}
      >
        {copy.retry}
      </Button>
      {note ? (
        <p
          role={note.kind === 'ok' ? 'status' : 'alert'}
          className={note.kind === 'ok' ? 'text-xs text-fg-muted' : 'text-xs text-danger'}
        >
          {note.text}
        </p>
      ) : null}
    </div>
  );
}
