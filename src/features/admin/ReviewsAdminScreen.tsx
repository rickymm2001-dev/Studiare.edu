// Reseñas (G3). Lista sencilla de las reseñas de los alumnos para esconderlas con motivo o mostrarlas otra vez. Cada
// cambio queda en la bitácora del panel. Solo con la bandera courseReviews prendida. Sin ella lleva a Accesos y no
// pide nada a la nube
import { useState } from 'react';
import { Navigate } from 'react-router';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import {
  COURSE_ADMIN_PAGE_SIZE,
  type AdminReview,
  type ReviewFilter,
} from '@/data/admin/courses/courseAdminApi';
import { isFeatureEnabled } from '@/config/featureFlags';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { Button } from '@/ui/components/button';
import { SelectField, TextAreaField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice, Pager, Panel } from './CourseAdminShared';
import { showDate } from './courseAdminDates';
import {
  failureOf,
  failureText,
  text,
  useActionNote,
  useCourseAdminLoad,
} from './courseAdminState';

const copy = text.reviews;

const FILTERS: readonly ReviewFilter[] = ['all', 'visible', 'hidden'];

function ReviewsList({ api }: { api: CourseAdminApi }) {
  const [status, setStatus] = useState<ReviewFilter>('all');
  const [page, setPage] = useState(0);
  const reviews = useCourseAdminLoad(
    () => api.listReviews({ status, page }),
    `${status}-${String(page)}`,
  );
  const [hiding, setHiding] = useState<AdminReview | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { note, setNote } = useActionNote();

  const alias = (review: AdminReview) => review.authorAlias ?? copy.noAlias;

  const finish = (changed: boolean, done: string) => {
    setNote({ kind: 'ok', text: changed ? done : copy.unchanged });
    reviews.reload();
  };

  const hide = async () => {
    if (!hiding) return;
    const trimmed = reason.trim();
    if (trimmed.length < 3 || trimmed.length > 300) {
      setError(copy.reasonNeeded);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await api.setReviewHidden(hiding.id, true, trimmed);
    setBusy(false);
    if (!result.ok) {
      setError(failureText(failureOf(result)));
      return;
    }
    setHiding(null);
    setReason('');
    finish(result.value, copy.hidden);
  };

  const show = async (review: AdminReview) => {
    setBusy(true);
    const result = await api.setReviewHidden(review.id, false, null);
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    finish(result.value, copy.shown);
  };

  return (
    <Panel title={copy.title} description={copy.description}>
      <SelectField
        label={copy.filterLabel}
        value={status}
        options={FILTERS.map((value) => ({ value, label: copy.filters[value] }))}
        onChange={(event) => {
          setStatus(event.target.value as ReviewFilter);
          setPage(0);
        }}
      />
      <ActionNote note={note} />
      {hiding ? (
        <ConfirmPanel
          title={copy.hideTitle}
          body={copy.hideBody}
          confirmLabel={copy.hideConfirm}
          busy={busy}
          error={error}
          onConfirm={() => void hide()}
          onCancel={() => {
            setHiding(null);
            setReason('');
            setError(null);
          }}
        >
          <TextAreaField
            label={copy.reasonLabel}
            hint={copy.reasonHint}
            value={reason}
            maxLength={300}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
        </ConfirmPanel>
      ) : null}
      {reviews.state.status === 'loading' ? <LoadingState /> : null}
      {reviews.state.status === 'failed' ? (
        <FailureNotice failure={reviews.state.failure} onRetry={reviews.reload} />
      ) : null}
      {reviews.state.status === 'ready' && reviews.state.value.rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.empty}</p>
      ) : null}
      {reviews.state.status === 'ready' && reviews.state.value.rows.length > 0 ? (
        <>
          <ul aria-label={copy.title} className="m-0 flex list-none flex-col gap-2 p-0">
            {reviews.state.value.rows.map((review) => (
              <li
                key={review.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-line p-3"
              >
                <div className="flex min-w-0 flex-col gap-1 text-sm">
                  <span className="font-semibold">
                    {review.subjectTitle}. {copy.rating(review.rating)}
                  </span>
                  <span className="text-fg-muted">
                    {copy.by(alias(review), showDate(review.createdAt))}
                  </span>
                  <span className="whitespace-pre-line break-words">
                    {review.body || copy.noBody}
                  </span>
                  {review.hiddenAt && review.hiddenReason ? (
                    <span className="text-fg-muted">
                      {copy.hiddenOn(showDate(review.hiddenAt), review.hiddenReason)}
                    </span>
                  ) : null}
                </div>
                {review.hiddenAt ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    aria-label={copy.showFor(review.subjectTitle, alias(review))}
                    onClick={() => void show(review)}
                  >
                    {copy.show}
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    aria-label={copy.hideFor(review.subjectTitle, alias(review))}
                    onClick={() => {
                      setHiding(review);
                      setReason('');
                      setError(null);
                    }}
                  >
                    {copy.hide}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            total={reviews.state.value.total}
            pageSize={COURSE_ADMIN_PAGE_SIZE}
            onPage={setPage}
          />
        </>
      ) : null}
    </Panel>
  );
}

export function ReviewsAdminScreen({
  api = courseAdminApi,
  enabled = isFeatureEnabled('courseReviews'),
}: {
  api?: CourseAdminApi;
  enabled?: boolean;
}) {
  if (!enabled) return <Navigate to={panelsLaneText.paths.courseAdminAccess} replace />;
  return <ReviewsList api={api} />;
}
