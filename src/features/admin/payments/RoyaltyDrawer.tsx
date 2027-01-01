// La regalía de la plataforma, en su cajón de Pagos. Qué parte de las ventas de cada instructor se retiene y entre quiénes
// se reparte. Se guarda aquí mismo y pide confirmar, porque cambia lo que le toca a cada instructor en las ventas nuevas.
// Los nombres y los porcentajes solo viven en la base. Si se cierra a medias, lo tecleado sigue ahí al volver a abrir
import { Percent } from 'lucide-react';
import { useState } from 'react';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { RoyaltyShare, SalesInsightsApi } from '@/data/admin/sales/types';
import { askSecondFactor } from '@/features/physician/secondFactor';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { Button } from '@/ui/components/button';
import { useCardNesting } from '@/ui/components/cardNesting';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';
import {
  readRoyalty,
  royaltyChanged,
  royaltyTotal,
  toRows,
  type RoyaltyRow,
} from '../board/royaltyDraft';
import { RoyaltyFields } from '../board/RoyaltySettings';
import { ConfirmPanel, FailureNotice } from '../CourseAdminShared';
import { failureOf, failureText, text as adminText, useCourseAdminLoad } from '../courseAdminState';
import { AccessRow } from './AccessList';

const text = royaltyTaxesText.platform;
const fields = adminBoardText.royalty;

const totalOf = (rows: readonly RoyaltyRow[]): string | null => {
  const total = royaltyTotal(rows);
  return total === null ? null : total === 0 ? fields.none : fields.total(total);
};

/** El renglón que dice cuánto se retiene y el cajón donde se cambia */
export function RoyaltyDrawer({
  api = salesInsightsApi,
  onSaved,
}: {
  api?: Pick<SalesInsightsApi, 'royalty' | 'saveRoyalty'>;
  onSaved: (message: string) => void;
}) {
  // Al regresar a la pestaña se vuelve a leer, por si se cambió en otro lado
  const visit = useCardNesting()?.visit ?? 0;
  const { state, reload, refresh } = useCourseAdminLoad(() => api.royalty(), String(visit));
  const [open, setOpen] = useState(false);
  // null es que no se ha tocado nada
  const [draft, setDraft] = useState<RoyaltyRow[] | null>(null);
  const [confirming, setConfirming] = useState<RoyaltyShare[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saved = state.status === 'ready' ? toRows(state.value) : null;
  const changed = saved !== null && draft !== null && royaltyChanged(saved, draft);

  const close = () => {
    if (busy) return;
    setError(null);
    // Con la confirmación a la vista, Escape regresa a los campos y no cierra el cajón
    if (confirming) setConfirming(null);
    else setOpen(false);
  };

  const ask = () => {
    if (draft === null) return;
    const read = readRoyalty(draft);
    if (read.ok) setConfirming(read.shares);
    else setError(read.error);
  };

  const save = async () => {
    if (confirming === null) return;
    setBusy(true);
    setError(null);
    const result = await api.saveRoyalty(confirming);
    setBusy(false);
    if (!result.ok) {
      if (result.reason === 'not_admin') askSecondFactor();
      setError(failureText(failureOf(result)));
      return;
    }
    setConfirming(null);
    setDraft(null);
    setOpen(false);
    refresh();
    onSaved(result.value ? text.saved : text.same);
  };

  const total = confirming?.reduce((sum, share) => sum + share.pct, 0) ?? 0;

  return (
    <>
      <AccessRow
        icon={Percent}
        title={text.title}
        hint={text.short}
        value={saved ? totalOf(saved) : state.status === 'failed' ? text.unread : null}
        onOpen={() => {
          setOpen(true);
        }}
      />
      <SideDrawer
        open={open}
        onClose={close}
        title={text.title}
        hint={text.hint}
        icon={Percent}
        closeLabel={adminText.payments.close}
        footer={
          saved === null || confirming !== null ? null : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="m-0 text-sm text-fg-muted">
                {changed ? text.unsaved : ''}
              </p>
              <Button disabled={!changed} onClick={ask}>
                {text.save}
              </Button>
            </div>
          )
        }
      >
        {state.status === 'loading' ? <LoadingState /> : null}
        {state.status === 'failed' ? (
          <FailureNotice failure={state.failure} onRetry={reload} />
        ) : null}
        {saved === null ? null : (
          <div className="flex flex-col gap-4">
            <RoyaltyFields
              rows={draft ?? saved}
              error={confirming === null ? error : null}
              disabled={busy || confirming !== null}
              onChange={(rows) => {
                setError(null);
                setDraft(rows);
              }}
            />
            {confirming === null ? null : (
              <ConfirmPanel
                tone="primary"
                title={text.confirmTitle}
                body={`${
                  confirming.length === 0
                    ? text.confirmNone
                    : text.confirmTotal(Math.round(total * 100) / 100)
                } ${saved.length === 0 ? text.confirmFirst : text.confirmBody}`}
                confirmLabel={busy ? text.saving : text.confirm}
                busy={busy}
                error={error}
                onConfirm={() => void save()}
                onCancel={() => {
                  setError(null);
                  setConfirming(null);
                }}
              />
            )}
          </div>
        )}
      </SideDrawer>
    </>
  );
}
