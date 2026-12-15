// Encuestas sobre próximos cursos, un panel de Administración (lámina 9 de Ricardo). Un renglón por curso con sus
// registros, los conteos por interés y por etapa, el cupón, la oferta y su vigencia. El número de registros abre la lista de
// personas. Siempre disponible para el admin, con la bandera courseWaitlist prendida o no, porque ver quién se registró y dar
// de baja a alguien no deben depender de que la página pública esté abierta
import { useState } from 'react';
import { upcomingAdminApi } from '@/data/admin/upcoming/api';
import type { UpcomingAdminApi, UpcomingSurvey } from '@/data/admin/upcoming/types';
import { waitlistAdminApi, type WaitlistAdminApi } from '@/data/waitlist/api';
import { WAITLIST_INTERESTS, WAITLIST_STAGES } from '@/data/waitlist/waitlist';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { Button } from '@/ui/components/button';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice } from './CourseAdminShared';
import { failureOf, failureText, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { RowAction, RowActions } from './RowAction';
import { SurveyEntries } from './surveys/SurveyEntries';
import { SurveyForm } from './surveys/SurveyForm';

const copy = waitlistLaneText.admin;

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

type Open = { id: string; kind: 'entries' | 'edit' | 'remove' } | { id: null; kind: 'new' };

export function WaitlistAdminScreen({
  surveys = upcomingAdminApi,
  entries = waitlistAdminApi,
}: {
  surveys?: UpcomingAdminApi;
  entries?: Pick<WaitlistAdminApi, 'list' | 'listAll' | 'remove'>;
}) {
  const list = useCourseAdminLoad(() => surveys.list(), 'encuestas');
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
              cell: (survey) => survey.couponCode ?? copy.noCoupon,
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
