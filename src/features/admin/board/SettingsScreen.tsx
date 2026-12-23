// Configuración, un apartado de Administración. Quién puede crear cuenta, los correos automáticos y la regalía de la
// plataforma. Los ajustes quedan en borrador y nada cambia hasta Guardar cambios. Invitar por correo sí va al momento, porque es una
// acción y no un ajuste. El aviso para todos también va al momento, con su propia confirmación. Ir a otro apartado del
// panel no pierde el borrador, porque el marco deja puesto lo ya abierto. Salir del panel con cambios sí pregunta
import { useContext, useEffect, useState } from 'react';
import { UNSAFE_DataRouterContext, type Location } from 'react-router';
import { sendBrowserTestAlert } from '@/app/sentrySink';
import { readEmailDelivery, saveEmailDelivery } from '@/data/cloud/adminEngagement';
import { loadCloud } from '@/data/cloud/client';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import { readRegistrationOpen, setRegistrationOpen } from '@/data/cloud/invitations';
import { askSecondFactor } from '@/features/physician/secondFactor';
import { UnsavedChangesGuard } from '@/features/shared/UnsavedChangesGuard';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { boardsText } from '@/i18n/lanes/boards';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Button } from '@/ui/components/button';
import { useCardNesting } from '@/ui/components/cardNesting';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { text as adminText } from '../courseAdminState';
import { EngagementSettings } from '../EngagementSettings';
import { InvitationsCard } from '../InvitationsCard';
import { readRoyalty, royaltyChanged, toRows } from './royaltyDraft';
import { RoyaltySettings } from './RoyaltySettings';
import { countChanges, samePaused, type Values } from './settingsDraft';
import { SiteNoticeCard } from './SiteNoticeCard';

const text = adminBoardText.settings;
const UNSAVED = {
  title: text.leaveTitle,
  body: text.leaveBody,
  stay: text.stay,
  leave: text.leave,
};
/** Dentro de Administración el borrador se queda, así que solo pregunta al salir de ahí */
const leavesPanel = (_from: Location, to: Location) =>
  to.pathname !== panelsNav.paths.admin && !to.pathname.startsWith(`${panelsNav.paths.admin}/`);

export function SettingsScreen({
  sales = salesInsightsApi,
}: {
  sales?: Pick<SalesInsightsApi, 'royalty' | 'saveRoyalty'>;
}) {
  const [state, setState] = useState<'loading' | 'failed' | { saved: Values; draft: Values }>(
    'loading',
  );
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<'saved' | 'failed' | null>(null);
  const [royaltyError, setRoyaltyError] = useState<string | null>(null);
  const recount = useRecount();
  // Al regresar al apartado se vuelve a leer, por si alguien más cambió algo. Con un borrador a medias se queda el borrador
  const visit = useCardNesting()?.visit ?? 0;
  const blockable = useContext(UNSAFE_DataRouterContext) !== null;

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      const cloud = await loadCloud();
      const [registration, delivery, royalty] = cloud
        ? await Promise.all([
            readRegistrationOpen(cloud),
            readEmailDelivery(cloud),
            sales.royalty(),
          ])
        : [null, null, null];
      if (stopped) return;
      if (registration === null || delivery === null) {
        setState((before) => (typeof before === 'object' ? before : 'failed'));
        return;
      }
      const values: Values = {
        open: registration,
        delivery,
        royalty: royalty.ok ? toRows(royalty.value) : null,
      };
      setState((before) =>
        typeof before === 'object' && countChanges(before.saved, before.draft) > 0
          ? before
          : { saved: values, draft: values },
      );
    };
    void load();
    return () => {
      stopped = true;
    };
  }, [visit, tick, sales]);

  const ready = typeof state === 'object' ? state : null;
  const changes = ready ? countChanges(ready.saved, ready.draft) : 0;

  const edit = (patch: Partial<Values>) => {
    setNote(null);
    if (patch.royalty) setRoyaltyError(null);
    setState((current) =>
      typeof current === 'object' ? { ...current, draft: { ...current.draft, ...patch } } : current,
    );
  };

  const save = async () => {
    if (!ready) return;
    const { saved, draft } = ready;
    const royalty = royaltyChanged(saved.royalty ?? [], draft.royalty ?? [])
      ? readRoyalty(draft.royalty ?? [])
      : null;
    // Con algo mal escrito no se guarda nada, para que quede claro qué falta
    if (royalty && !royalty.ok) {
      setRoyaltyError(royalty.error);
      return;
    }
    setBusy(true);
    setNote(null);
    let now = saved;
    try {
      const cloud = await loadCloud();
      if (cloud) {
        // Cada ajuste se guarda por su lado. El que sí quedó deja de contar como cambio aunque el otro falle
        if (draft.open !== saved.open && (await setRegistrationOpen(cloud, draft.open))) {
          now = { ...now, open: draft.open };
        }
        const emails =
          draft.delivery.enabled !== saved.delivery.enabled ||
          !samePaused(draft.delivery.paused, saved.delivery.paused);
        if (emails && (await saveEmailDelivery(cloud, draft.delivery))) {
          now = { ...now, delivery: draft.delivery };
        }
        if (royalty) {
          const result = await sales.saveRoyalty(royalty.shares);
          if (result.ok) now = { ...now, royalty: toRows(royalty.shares) };
          else if (result.reason === 'invalid' && result.message) setRoyaltyError(result.message);
        }
      }
    } finally {
      setBusy(false);
    }
    const left = countChanges(now, draft);
    // Si no se pudo, puede faltar el código del segundo factor
    if (left > 0) askSecondFactor();
    setState({ saved: now, draft });
    setNote(left > 0 ? 'failed' : 'saved');
    if (now !== saved) recount();
  };

  return (
    <div className="flex flex-col gap-5">
      {blockable && changes > 0 ? (
        <UnsavedChangesGuard dirty leaves={leavesPanel} text={UNSAVED} />
      ) : null}
      {state === 'loading' ? <LoadingState /> : null}
      {state === 'failed' ? (
        <ErrorState
          description={adminText.failed.network}
          onRetry={() => {
            setState('loading');
            setTick((value) => value + 1);
          }}
        />
      ) : null}
      {ready ? (
        <>
          <p className="font-semibold text-fg">
            {boardsText.admin.status.settings(ready.saved.open, ready.saved.delivery.enabled)}
          </p>
          <InvitationsCard
            draft={{
              saved: ready.saved.open,
              open: ready.draft.open,
              note:
                ready.draft.open === ready.saved.open
                  ? null
                  : ready.draft.open
                    ? text.willOpen
                    : text.willClose,
              disabled: busy,
              onChange: (value) => {
                edit({ open: value });
              },
            }}
          />
          <EngagementSettings
            sendBrowserTest={sendBrowserTestAlert}
            draft={{
              value: ready.draft.delivery,
              disabled: busy,
              onChange: (value) => {
                edit({ delivery: value });
              },
            }}
          />
          <RoyaltySettings
            rows={ready.draft.royalty}
            error={royaltyError}
            disabled={busy}
            onChange={(rows) => {
              edit({ royalty: rows });
            }}
          />
          {/* El aviso general se guarda por su lado, con su propia confirmación */}
          <SiteNoticeCard />
          <p className="m-0 text-sm text-fg-muted">{adminSettingsText.drawerPointer}</p>
          {/* Fijo abajo, para que Guardar siempre se vea. En el teléfono queda arriba del menú de la app */}
          <div className="sticky bg-surface bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 sm:-mx-5 sm:px-5 lg:bottom-0">
            <p
              role={note === 'failed' ? 'alert' : 'status'}
              className={
                note === 'failed'
                  ? 'flex-1 basis-56 text-sm text-danger'
                  : 'flex-1 basis-40 text-sm text-fg-muted'
              }
            >
              {note === 'failed'
                ? text.failed
                : note === 'saved'
                  ? text.saved
                  : changes > 0
                    ? text.pending(changes)
                    : text.nothingToSave}
            </p>
            <Button disabled={busy || changes === 0} onClick={() => void save()}>
              {busy ? text.saving : text.save}
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}
