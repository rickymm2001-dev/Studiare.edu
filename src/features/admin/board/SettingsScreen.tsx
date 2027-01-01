// Configuración, un apartado de Administración. Quién puede crear cuenta y los correos automáticos. Los ajustes quedan en
// borrador y nada cambia hasta Guardar cambios. Invitar por correo sí va al momento, porque es una acción y no un ajuste.
// Ir a otro apartado del panel no pierde el borrador, porque el marco deja puesto lo ya abierto. Salir del panel con
// cambios sí pregunta. La regalía se edita en Ventas, en Pagos, y el aviso para todos en Por revisar. Cómo está el
// registro y el envío ya lo dice el marco junto a las pestañas, así que aquí no se repite
import { useContext, useEffect, useRef, useState } from 'react';
import { Link, UNSAFE_DataRouterContext, useLocation, type Location } from 'react-router';
import { sendBrowserTestAlert } from '@/app/sentrySink';
import { readEmailDelivery, saveEmailDelivery } from '@/data/cloud/adminEngagement';
import { loadCloud } from '@/data/cloud/client';
import { readRegistrationOpen, setRegistrationOpen } from '@/data/cloud/invitations';
import { askSecondFactor } from '@/features/physician/secondFactor';
import { UnsavedChangesGuard } from '@/features/shared/UnsavedChangesGuard';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Button } from '@/ui/components/button';
import { useCardNesting } from '@/ui/components/cardNesting';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { asksForFailedEmails, NOTICE_PATH } from '../adminPlaces';
import { text as adminText } from '../courseAdminState';
import { EngagementSettings } from '../EngagementSettings';
import { InvitationsCard } from '../InvitationsCard';
import { countChanges, samePaused, type Values } from './settingsDraft';

const text = adminBoardText.settings;
const pointer = adminSettingsText.drawerPointer;
const LINK = 'font-semibold text-primary-ink underline underline-offset-4 hover:decoration-2';
const UNSAVED = {
  title: text.leaveTitle,
  body: text.leaveBody,
  stay: text.stay,
  leave: text.leave,
};
/** Dentro de Administración el borrador se queda, así que solo pregunta al salir de ahí */
const leavesPanel = (_from: Location, to: Location) =>
  to.pathname !== panelsNav.paths.admin && !to.pathname.startsWith(`${panelsNav.paths.admin}/`);

export function SettingsScreen() {
  const [state, setState] = useState<'loading' | 'failed' | { saved: Values; draft: Values }>(
    'loading',
  );
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  // Lo que pasó al guardar o al descartar. Vale mientras se está en el apartado, al regresar ya no es noticia
  const [told, setNote] = useState<{
    note: 'saved' | 'failed' | 'discarded';
    visit: number;
  } | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const recount = useRecount();
  // Al regresar al apartado se vuelve a leer, por si alguien más cambió algo. Con un borrador a medias se queda el borrador
  const visit = useCardNesting()?.visit ?? 0;
  const note = told?.visit === visit ? told.note : null;
  const { key, search } = useLocation();
  const blockable = useContext(UNSAFE_DataRouterContext) !== null;

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      const cloud = await loadCloud();
      const [registration, delivery] = cloud
        ? await Promise.all([readRegistrationOpen(cloud), readEmailDelivery(cloud)])
        : [null, null];
      if (stopped) return;
      if (registration === null || delivery === null) {
        setState((before) => (typeof before === 'object' ? before : 'failed'));
        return;
      }
      const values: Values = { open: registration, delivery };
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
  }, [visit, tick]);

  const ready = typeof state === 'object' ? state : null;
  const changes = ready ? countChanges(ready.saved, ready.draft) : 0;

  const edit = (patch: Partial<Values>) => {
    setNote(null);
    setState((current) =>
      typeof current === 'object' ? { ...current, draft: { ...current.draft, ...patch } } : current,
    );
  };

  const save = async () => {
    if (!ready) return;
    const { saved, draft } = ready;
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
      }
    } finally {
      setBusy(false);
    }
    const left = countChanges(now, draft);
    // Si no se pudo, puede faltar el código del segundo factor
    if (left > 0) askSecondFactor();
    setState({ saved: now, draft });
    setNote({ note: left > 0 ? 'failed' : 'saved', visit });
    // Ya sin cambios se va el botón, así que el foco pasa a lo que dice cómo quedó
    if (left === 0) status.current?.focus();
    if (now !== saved) recount();
  };

  const discard = () => {
    if (!ready) return;
    setNote({ note: 'discarded', visit });
    setState({ saved: ready.saved, draft: ready.saved });
    status.current?.focus();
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
            toFailed={asksForFailedEmails(search) ? key : null}
            draft={{
              value: ready.draft.delivery,
              disabled: busy,
              onChange: (value) => {
                edit({ delivery: value });
              },
            }}
          />
          <p className="m-0 text-sm text-fg-muted">
            {pointer.royalty}{' '}
            <Link to={panelsNav.paths.adminCommissions} className={LINK}>
              {pointer.royaltyLink}
            </Link>
            . {pointer.notice}{' '}
            <Link to={NOTICE_PATH} className={LINK}>
              {pointer.noticeLink}
            </Link>
            .
          </p>
          {/* Solo con algo sin guardar o algo que decir. Fijo abajo, para que Guardar se vea, y en el teléfono arriba del
              menú de la app */}
          {changes > 0 || note !== null ? (
            <div className="sticky bg-surface bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 sm:-mx-5 sm:px-5 lg:bottom-0">
              <p
                ref={status}
                tabIndex={-1}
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
              {changes > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="ghost" disabled={busy} onClick={discard}>
                    {adminSettingsText.rules.discard}
                  </Button>
                  <Button disabled={busy} onClick={() => void save()}>
                    {busy ? text.saving : text.save}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
