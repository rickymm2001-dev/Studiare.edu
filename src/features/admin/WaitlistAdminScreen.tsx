// Encuestas sobre próximos cursos, un panel de Administración (lámina 9 de Ricardo). A la izquierda las encuestas, con los
// conteos por interés y por etapa, el cupón y la oferta de la elegida, y a la derecha quiénes se registraron en ella. Avisar
// que ya abrió manda el correo de apertura a quienes se registraron, después de confirmar a cuántos.
// Siempre disponible para el admin, con la bandera courseWaitlist prendida o no, porque ver quién se registró y dar
// de baja a alguien no deben depender de que la página pública esté abierta
import { Mail, Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { upcomingAdminApi } from '@/data/admin/upcoming/api';
import type { UpcomingAdminApi, UpcomingSurvey } from '@/data/admin/upcoming/types';
import { loadCloud } from '@/data/cloud/client';
import { COUPON_CODE, createCouponsApi, type CouponsApi } from '@/data/commerce/couponsAdmin';
import { waitlistAdminApi, type WaitlistAdminApi } from '@/data/waitlist/api';
import { WAITLIST_INTERESTS, WAITLIST_STAGES } from '@/data/waitlist/waitlist';
import { SECTION_CARD } from '@/features/shared/panels/panelSections';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { Switch } from '@/ui/components/switch';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice } from './CourseAdminShared';
import { failureOf, failureText, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { targetState } from './panelTarget';
import { afterMenu } from './prices/afterMenu';
import { MoreButton } from './prices/MoreButton';
import { SurveyEntries } from './surveys/SurveyEntries';
import { SurveyForm } from './surveys/SurveyForm';
import { SurveyOpenNotice } from './surveys/SurveyOpenNotice';

const copy = waitlistLaneText.admin;
const mark = panelsLaneText.courseAdmin.surveyCoupon;
const listCopy = panelsLaneText.courseAdmin.surveys;
const COUPONS_PATH = `${panelsNav.paths.admin}/${panelsNav.adminPanels.coupons}`;
const defaultCoupons: Pick<CouponsApi, 'list'> = createCouponsApi(loadCloud);

interface CountRow {
  key: string;
  label: string;
  n: number;
}

/** Solo las respuestas que alguien dio. Una lista de ceros no dice nada */
const interestRows = (survey: UpcomingSurvey): CountRow[] =>
  WAITLIST_INTERESTS.map((key) => ({
    key,
    label: waitlistLaneText.interests[key],
    n: survey.interests[key] ?? 0,
  })).filter((row) => row.n > 0);

const stageRows = (survey: UpcomingSurvey): CountRow[] =>
  [
    ...WAITLIST_STAGES.map((key) => ({
      key,
      label: waitlistLaneText.stages[key],
      n: survey.stages[key] ?? 0,
    })),
    { key: 'none', label: copy.noStage, n: survey.stages.none ?? 0 },
  ].filter((row) => row.n > 0);

/** Cada respuesta con su barra, en proporción a cuántas personas se registraron en la encuesta */
function Counts({
  title,
  rows,
  total,
}: {
  title: string;
  rows: readonly CountRow[];
  total: number;
}) {
  const all = Math.max(total, ...rows.map((row) => row.n), 1);
  return (
    <div className="flex flex-col gap-1">
      <p className="m-0 text-xs font-semibold text-fg-muted">{title}</p>
      {rows.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{copy.noAnswers}</p>
      ) : (
        <dl className="m-0 flex flex-col gap-1 text-sm">
          {rows.map((row) => (
            <div key={row.key} className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-center gap-2">
              <dt className="text-fg">{row.label}</dt>
              <dd className="m-0 flex items-center justify-end gap-2 font-semibold text-fg tabular-nums">
                <span
                  aria-hidden
                  className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
                >
                  <span
                    className="rounded-full bg-indicator/60"
                    style={{ width: `${String(Math.round((row.n / all) * 100))}%` }}
                  />
                </span>
                {row.n.toLocaleString('es-MX')}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/**
 * El código que promete la encuesta. La encuesta solo guarda el texto, el cupón se crea aparte en Cupones, así que uno
 * que no está en el catálogo se marca. known es null mientras el catálogo no se pudo leer, y entonces no se marca nada
 */
function SurveyCoupon({
  survey,
  known,
  panelOn,
}: {
  survey: UpcomingSurvey;
  known: ReadonlySet<string> | null;
  panelOn: boolean;
}) {
  const code = survey.couponCode;
  if (code === null) return <>{copy.noCoupon}</>;
  const clean = code.trim().toUpperCase();
  if (known === null || known.has(clean)) return <>{code}</>;
  return (
    <>
      {code}
      <span className="mt-1 flex flex-col items-start gap-1 break-normal">
        <Badge variant="warning">{mark.missing}</Badge>
        {!COUPON_CODE.test(clean) ? (
          <span className="text-xs text-fg-muted">{mark.unfit}</span>
        ) : panelOn ? (
          <Link
            to={COUPONS_PATH}
            state={targetState({
              coupon: { code: clean, percent: survey.discountPct > 0 ? survey.discountPct : null },
            })}
            aria-label={mark.createFor(clean)}
            className="text-sm font-semibold text-primary-ink underline underline-offset-4"
          >
            {mark.create}
          </Link>
        ) : (
          <span className="text-xs text-fg-muted">{mark.flagOff}</span>
        )}
      </span>
    </>
  );
}

type Open = { id: string; kind: 'edit' | 'remove' | 'notify' } | { id: null; kind: 'new' };

export function WaitlistAdminScreen({
  surveys = upcomingAdminApi,
  entries = waitlistAdminApi,
  coupons = defaultCoupons,
  couponsPanelOn = isFeatureEnabled('courseCart'),
}: {
  surveys?: UpcomingAdminApi;
  entries?: Pick<WaitlistAdminApi, 'list' | 'listAll' | 'remove'>;
  /** El catálogo de cupones, para marcar el código de una encuesta que todavía no existe */
  coupons?: Pick<CouponsApi, 'list'>;
  /** El panel de Cupones vive detrás de la bandera del carrito */
  couponsPanelOn?: boolean;
}) {
  const list = useCourseAdminLoad(() => surveys.list(), 'encuestas');
  const catalog = useCourseAdminLoad(() => coupons.list(), 'cupones-de-encuestas');
  const catalogState = catalog.state;
  const known = useMemo(
    () =>
      catalogState.status === 'ready'
        ? new Set(catalogState.value.map((coupon) => coupon.code.trim().toUpperCase()))
        : null,
    [catalogState],
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { note, setNote } = useActionNote();
  const recount = useRecount();

  const show = (next: Open) => {
    setNote(null);
    setError(null);
    setOpen(next);
  };
  const close = () => {
    setOpen(null);
    setError(null);
  };
  const done = (message: string) => {
    close();
    setNote({ kind: 'ok', text: message });
    list.refresh();
    recount();
  };

  const toggle = async (survey: UpcomingSurvey) => {
    setBusy(true);
    setNote(null);
    const result = await surveys.setActive(survey.id, !survey.active);
    setBusy(false);
    if (result.ok)
      done(survey.active ? copy.deactivated(survey.title) : copy.activated(survey.title));
    else setNote({ kind: 'error', text: failureText(failureOf(result)) });
  };

  const remove = async (survey: UpcomingSurvey) => {
    setBusy(true);
    setError(null);
    const result = await surveys.remove(survey.id);
    setBusy(false);
    if (result.ok) done(copy.surveyRemoved(survey.title));
    else setError(failureText(failureOf(result)));
  };

  const rows = list.state.status === 'ready' ? list.state.value : [];
  // Siempre hay una elegida, la primera mientras no se toque otra
  const current = rows.find((survey) => survey.id === chosen) ?? rows[0] ?? null;

  /** Lo que se abre de la encuesta elegida, arriba de sus registros */
  const action = (survey: UpcomingSurvey) => {
    if (open?.id !== survey.id) return null;
    if (open.kind === 'edit') {
      return (
        <SurveyForm
          survey={survey}
          save={(input) => surveys.update(survey.id, input)}
          onDone={(title) => {
            done(copy.saved(title));
          }}
          onCancel={close}
        />
      );
    }
    if (open.kind === 'notify') {
      return <SurveyOpenNotice api={surveys} survey={survey} onSent={done} onClose={close} />;
    }
    return (
      <ConfirmPanel
        title={copy.removeSurveyTitle(survey.title)}
        body={copy.removeSurveyBody}
        confirmLabel={copy.removeSurveyConfirm}
        busy={busy}
        error={error}
        onConfirm={() => void remove(survey)}
        onCancel={close}
      />
    );
  };

  const newSurvey = (
    <Button
      variant="secondary"
      size="sm"
      className="self-start max-sm:min-h-touch"
      onClick={() => {
        show({ id: null, kind: 'new' });
      }}
    >
      <Plus aria-hidden />
      {copy.newSurvey}
    </Button>
  );
  const newForm = (
    <SurveyForm
      save={(input) => surveys.create(input)}
      onDone={(title) => {
        done(copy.created(title));
      }}
      onCancel={close}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <ActionNote note={note} />
      {list.state.status === 'loading' ? <LoadingState /> : null}
      {list.state.status === 'failed' ? (
        <FailureNotice failure={list.state.failure} onRetry={list.reload} />
      ) : null}
      {list.state.status === 'ready' && rows.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{copy.surveysEmpty}</p>
      ) : null}
      {current ? (
        <div className="grid items-start gap-4 xl:grid-cols-[19rem_minmax(0,1fr)]">
          <div className={cn(SECTION_CARD, 'flex min-w-0 flex-col gap-3 sm:p-4')}>
            <ul
              aria-label={copy.surveysLabel}
              className="m-0 flex list-none flex-col divide-y divide-line border-b border-line p-0"
            >
              {rows.map((survey) => (
                <SurveyItem
                  key={survey.id}
                  survey={survey}
                  selected={survey.id === current.id}
                  busy={busy}
                  coupon={<SurveyCoupon survey={survey} known={known} panelOn={couponsPanelOn} />}
                  onSelect={() => {
                    setChosen(survey.id);
                    setNote(null);
                    close();
                  }}
                  onToggle={() => void toggle(survey)}
                  onOpen={(kind) => {
                    show({ id: survey.id, kind });
                  }}
                />
              ))}
            </ul>
            {open?.kind === 'new' ? null : newSurvey}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {open?.kind === 'new' ? newForm : action(current)}
            {/* Al crear una encuesta no salen los registros de otra */}
            {open?.kind === 'new' ? null : (
              <SurveyEntries
                key={current.slug}
                api={entries}
                slug={current.slug}
                title={current.title}
                total={current.registered}
                onRemoved={() => {
                  list.refresh();
                  recount();
                }}
              />
            )}
          </div>
        </div>
      ) : open?.kind === 'new' ? (
        newForm
      ) : (
        newSurvey
      )}
    </div>
  );
}

/** Una encuesta de la lista. La elegida enseña sus conteos, su cupón, su oferta y lo que se puede hacer con ella */
function SurveyItem({
  survey,
  selected,
  busy,
  coupon,
  onSelect,
  onToggle,
  onOpen,
}: {
  survey: UpcomingSurvey;
  selected: boolean;
  busy: boolean;
  coupon: ReactNode;
  onSelect: () => void;
  onToggle: () => void;
  onOpen: (kind: 'edit' | 'remove' | 'notify') => void;
}) {
  const id = useId();
  return (
    <li className="flex flex-col gap-3 py-2 first:pt-0">
      <button
        type="button"
        aria-current={selected ? 'true' : undefined}
        aria-label={copy.openEntries(survey.registered, survey.title)}
        onClick={onSelect}
        className={cn(
          'flex min-h-touch w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left',
          selected ? 'bg-primary-soft' : 'hover:bg-muted',
        )}
      >
        <span className="min-w-0">
          <span className="block font-semibold text-heading">{survey.title}</span>
          {survey.active ? null : (
            <span className="block text-xs text-fg-muted">{copy.hidden}</span>
          )}
        </span>
        <span className="text-right text-xs text-fg-muted">
          <span className="block text-base font-bold text-fg tabular-nums">
            {survey.registered.toLocaleString('es-MX')}
          </span>
          {copy.surveyCols.registered}
        </span>
      </button>
      {selected ? (
        <div className="flex flex-col gap-3 px-2.5 pb-2">
          <div className="flex items-center gap-2">
            <span aria-hidden className="text-sm font-semibold text-fg">
              {listCopy.active}
            </span>
            <span id={id} className="sr-only">
              {listCopy.activeFor(survey.title)}
            </span>
            <Switch labelledBy={id} checked={survey.active} disabled={busy} onChange={onToggle} />
            <span className="ml-auto">
              <Menu trigger={<MoreButton label={listCopy.menuFor(survey.title)} busy={busy} />}>
                <MenuItem
                  aria-label={copy.editLabel(survey.title)}
                  onSelect={() => {
                    afterMenu(() => {
                      onOpen('edit');
                    });
                  }}
                >
                  <Pencil aria-hidden />
                  {copy.edit}
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  danger
                  aria-label={copy.removeSurveyLabel(survey.title)}
                  onSelect={() => {
                    afterMenu(() => {
                      onOpen('remove');
                    });
                  }}
                >
                  <Trash2 aria-hidden />
                  {copy.removeSurvey}
                </MenuItem>
              </Menu>
            </span>
          </div>
          <Counts
            title={copy.surveyCols.interest}
            rows={interestRows(survey)}
            total={survey.registered}
          />
          <Counts
            title={copy.surveyCols.stage}
            rows={stageRows(survey)}
            total={survey.registered}
          />
          <dl className="m-0 flex flex-col gap-1.5 text-sm">
            <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
              <dt className="text-fg-muted">{copy.surveyCols.coupon}</dt>
              <dd className="m-0 font-semibold break-all text-fg">{coupon}</dd>
            </div>
            <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
              <dt className="text-fg-muted">{copy.surveyCols.offer}</dt>
              <dd className="m-0 text-fg">
                {survey.discountPct > 0 ? copy.discount(survey.discountPct) : copy.noDiscount}
              </dd>
            </div>
            {survey.discountPct > 0 ? (
              <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
                <dt className="text-fg-muted">{copy.surveyCols.validity}</dt>
                <dd className="m-0 text-fg">{copy.days(survey.discountDays)}</dd>
              </div>
            ) : null}
          </dl>
          <Button
            variant="tint"
            size="sm"
            className="self-start max-sm:min-h-touch"
            disabled={busy}
            aria-label={copy.openNotice.actionLabel(survey.title)}
            onClick={() => {
              onOpen('notify');
            }}
          >
            <Mail aria-hidden />
            {copy.openNotice.action}
          </Button>
        </div>
      ) : null}
    </li>
  );
}
