// Configuración, el cajón de la derecha de Administración. Quién puede crear cuenta, los correos automáticos y la regalía de
// la plataforma. Los ajustes quedan en borrador y nada cambia hasta Guardar cambios. Invitar por correo sí va al momento, porque es una
// acción y no un ajuste. El aviso para todos también va al momento, con su propia confirmación
import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { sendBrowserTestAlert } from '@/app/sentrySink';
import { readEmailDelivery, saveEmailDelivery } from '@/data/cloud/adminEngagement';
import { loadCloud } from '@/data/cloud/client';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import { readRegistrationOpen, setRegistrationOpen } from '@/data/cloud/invitations';
import { askSecondFactor } from '@/features/physician/secondFactor';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { boardsText } from '@/i18n/lanes/boards';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { Button } from '@/ui/components/button';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { SideDrawer } from '@/ui/components/side-drawer';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { text as adminText } from '../courseAdminState';
import { ConfirmPanel } from '../CourseAdminShared';
import { EngagementSettings } from '../EngagementSettings';
import { InvitationsCard } from '../InvitationsCard';
import { readRoyalty, royaltyChanged, toRows } from './royaltyDraft';
import { RoyaltySettings } from './RoyaltySettings';
import { countChanges, samePaused, type Values } from './settingsDraft';
import { SiteNoticeCard } from './SiteNoticeCard';

const text = adminBoardText.settings;
// El cajón ya pone el marco y el título, así que las tarjetas van sin borde
const NESTING = { title: text.title, visit: 1 };

export function SettingsDrawer({
  open,
  onClose,
  sales = salesInsightsApi,
}: {
  open: boolean;
  onClose: () => void;
  sales?: Pick<SalesInsightsApi, 'royalty' | 'saveRoyalty'>;
}) {
  const [state, setState] = useState<'loading' | 'failed' | { saved: Values; draft: Values }>(
    'loading',
  );
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<'saved' | 'failed' | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [royaltyError, setRoyaltyError] = useState<string | null>(null);
  const recount = useRecount();

  useEffect(() => {
    if (!open) return;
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
        setState('failed');
        return;
      }
      const values: Values = {
        open: registration,
        delivery,
        royalty: royalty.ok ? toRows(royalty.value) : null,
      };
      setState({ saved: values, draft: values });
    };
    void load();
    return () => {
      stopped = true;
    };
  }, [open, tick, sales]);

  const ready = typeof state === 'object' ? state : null;
  const changes = ready ? countChanges(ready.saved, ready.draft) : 0;

  const close = () => {
    setState('loading');
    setNote(null);
    setLeaving(false);
    setRoyaltyError(null);
    onClose();
  };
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
    <SideDrawer
      open={open}
      onClose={() => {
        if (changes > 0) setLeaving(true);
        else close();
      }}
      title={text.title}
      hint={
        ready
          ? boardsText.admin.status.settings(ready.saved.open, ready.saved.delivery.enabled)
          : null
      }
      icon={SlidersHorizontal}
      closeLabel={text.close}
      footer={
        leaving ? (
          <ConfirmPanel
            title={text.leaveTitle}
            body={text.leaveBody}
            confirmLabel={text.leave}
            busy={false}
            onConfirm={close}
            onCancel={() => {
              setLeaving(false);
            }}
            cancelLabel={text.stay}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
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
        )
      }
    >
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
        <CardNestingContext value={NESTING}>
          <div className="flex flex-col gap-5">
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
          </div>
        </CardNestingContext>
      ) : null}
    </SideDrawer>
  );
}
