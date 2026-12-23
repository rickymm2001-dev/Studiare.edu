// Encuestas sobre próximos cursos, un panel de Administración (lámina 9 de Ricardo). Un renglón por curso con sus
// registros, los conteos por interés y por etapa, el cupón, la oferta y su vigencia. El número de registros abre la lista de
// personas, y Avisar que ya abrió manda el correo de apertura a quienes se registraron, después de confirmar a cuántos.
// Siempre disponible para el admin, con la bandera courseWaitlist prendida o no, porque ver quién se registró y dar
// de baja a alguien no deben depender de que la página pública esté abierta
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { upcomingAdminApi } from '@/data/admin/upcoming/api';
import type { UpcomingAdminApi, UpcomingSurvey } from '@/data/admin/upcoming/types';
import { loadCloud } from '@/data/cloud/client';
import { COUPON_CODE, createCouponsApi, type CouponsApi } from '@/data/commerce/couponsAdmin';
import { waitlistAdminApi, type WaitlistAdminApi } from '@/data/waitlist/api';
import { WAITLIST_INTERESTS, WAITLIST_STAGES } from '@/data/waitlist/waitlist';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice } from './CourseAdminShared';
import { failureOf, failureText, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { targetState } from './panelTarget';
import { RowAction, RowActions } from './RowAction';
import { SurveyEntries } from './surveys/SurveyEntries';
import { SurveyForm } from './surveys/SurveyForm';
import { SurveyOpenNotice } from './surveys/SurveyOpenNotice';

const copy = waitlistLaneText.admin;
const mark = panelsLaneText.courseAdmin.surveyCoupon;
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

function Counts({ rows }: { rows: readonly CountRow[] }) {
  if (rows.length === 0) return <span className="text-fg-muted">{copy.noAnswers}</span>;
  return (
    <dl className="m-0 flex w-full flex-col gap-1 sm:max-w-60 sm:min-w-40">
      {rows.map((row) => (
        <div key={row.key} className="flex justify-between gap-4">
          <dt className="text-fg-muted">{row.label}</dt>
          <dd className="m-0 font-semibold text-fg">{row.n}</dd>
        </div>
      ))}
    </dl>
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

type Open =
  { id: string; kind: 'entries' | 'edit' | 'remove' | 'notify' } | { id: null; kind: 'new' };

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
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { note, setNote } = useActionNote();
  const recount = useRecount();

  const show = (next: Open) => {
    setNote(null);
    setError(null);
    setOpen(open?.id === next.id && open.kind === next.kind ? null : next);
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

  const detail = (survey: UpcomingSurvey) => {
    if (open?.id !== survey.id) return null;
    if (open.kind === 'entries') {
      return (
        <SurveyEntries
          api={entries}
          slug={survey.slug}
          title={survey.title}
          total={survey.registered}
          onRemoved={() => {
            list.refresh();
            recount();
          }}
          onClose={close}
        />
      );
    }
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

  return (
    <div className="flex flex-col gap-4">
      <ActionNote note={note} />
      {list.state.status === 'loading' ? <LoadingState /> : null}
      {list.state.status === 'failed' ? (
        <FailureNotice failure={list.state.failure} onRetry={list.reload} />
      ) : null}
      {list.state.status === 'ready' && list.state.value.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{copy.surveysEmpty}</p>
      ) : null}
      {list.state.status === 'ready' && list.state.value.length > 0 ? (
        <ResultTable
          framed
          caption={copy.surveysLabel}
          rows={list.state.value}
          rowKey={(survey) => survey.id}
          detail={detail}
          columns={[
            {
              id: 'course',
              header: copy.surveyCols.course,
              title: true,
              cell: (survey) => (
                <>
                  {survey.title}
                  {survey.active ? null : (
                    <span className="block text-xs font-normal text-fg-muted">{copy.hidden}</span>
                  )}
                </>
              ),
            },
            {
              id: 'registered',
              header: copy.surveyCols.registered,
              cell: (survey) => (
                <RowAction
                  aria-label={copy.openEntries(survey.registered, survey.title)}
                  aria-expanded={open?.id === survey.id && open.kind === 'entries'}
                  className="underline decoration-dotted underline-offset-4"
                  onClick={() => {
                    show({ id: survey.id, kind: 'entries' });
                  }}
                >
                  {survey.registered.toLocaleString('es-MX')}
                </RowAction>
              ),
            },
            {
              id: 'interest',
              header: copy.surveyCols.interest,
              className: 'sm:pr-8',
              cell: (survey) => <Counts rows={interestRows(survey)} />,
            },
            {
              id: 'stage',
              header: copy.surveyCols.stage,
              className: 'sm:pr-8',
              cell: (survey) => <Counts rows={stageRows(survey)} />,
            },
            {
              id: 'coupon',
              header: copy.surveyCols.coupon,
              className: 'break-all',
              cell: (survey) => (
                <SurveyCoupon survey={survey} known={known} panelOn={couponsPanelOn} />
              ),
            },
            {
              id: 'offer',
              header: copy.surveyCols.offer,
              cell: (survey) =>
                survey.discountPct > 0 ? copy.discount(survey.discountPct) : copy.noDiscount,
            },
            {
              id: 'validity',
              header: copy.surveyCols.validity,
              cell: (survey) => (survey.discountPct > 0 ? copy.days(survey.discountDays) : ''),
            },
            {
              id: 'actions',
              header: copy.surveyCols.actions,
              actions: true,
              cell: (survey) => (
                <RowActions stacked>
                  <RowAction
                    disabled={busy}
                    aria-label={
                      survey.active
                        ? copy.deactivateLabel(survey.title)
                        : copy.activateLabel(survey.title)
                    }
                    onClick={() => void toggle(survey)}
                  >
                    {survey.active ? copy.deactivate : copy.activate}
                  </RowAction>
                  <RowAction
                    disabled={busy}
                    aria-label={copy.editLabel(survey.title)}
                    onClick={() => {
                      show({ id: survey.id, kind: 'edit' });
                    }}
                  >
                    {copy.edit}
                  </RowAction>
                  <RowAction
                    disabled={busy}
                    aria-label={copy.openNotice.actionLabel(survey.title)}
                    aria-expanded={open?.id === survey.id && open.kind === 'notify'}
                    onClick={() => {
                      show({ id: survey.id, kind: 'notify' });
                    }}
                  >
                    {copy.openNotice.action}
                  </RowAction>
                  <RowAction
                    disabled={busy}
                    aria-label={copy.removeSurveyLabel(survey.title)}
                    onClick={() => {
                      show({ id: survey.id, kind: 'remove' });
                    }}
                  >
                    {copy.removeSurvey}
                  </RowAction>
                </RowActions>
              ),
            },
          ]}
        />
      ) : null}
      {open?.kind === 'new' ? (
        <SurveyForm
          save={(input) => surveys.create(input)}
          onDone={(title) => {
            done(copy.created(title));
          }}
          onCancel={close}
        />
      ) : (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => {
            show({ id: null, kind: 'new' });
          }}
        >
          {copy.newSurvey}
        </Button>
      )}
    </div>
  );
}
