// Reseñas (G3). Lista sencilla de las reseñas de los alumnos para esconderlas con motivo o mostrarlas otra vez. Cada
// cambio queda en la bitácora del panel. Solo con la bandera courseReviews prendida. Sin ella el panel no sale
// en Administración
import { EyeOff } from 'lucide-react';
import { useState } from 'react';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import {
  COURSE_ADMIN_PAGE_SIZE,
  type AdminReview,
  type ReviewFilter,
} from '@/data/admin/courses/courseAdminApi';
import { isFeatureEnabled } from '@/config/featureFlags';
import { Stars } from '@/features/alumniReviews/Stars';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { TextAreaField } from '@/ui/components/field';
import { FilterChip } from '@/ui/components/filter-chip';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice, Pager } from './CourseAdminShared';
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

  const ready = reviews.state.status === 'ready' ? reviews.state.value : null;

  return (
    <section aria-label={copy.title} className="flex flex-col gap-3">
      <div role="group" aria-label={copy.filterLabel} className="flex flex-wrap gap-2">
        {FILTERS.map((value) => (
          <FilterChip
            key={value}
            pressed={status === value}
            onPressedChange={() => {
              if (status === value) return;
              setStatus(value);
              setPage(0);
              setHiding(null);
              setReason('');
              setError(null);
            }}
          >
            {copy.filters[value]}
          </FilterChip>
        ))}
      </div>
      <p className="m-0 max-w-[75ch] text-sm text-fg-muted">{copy.description}</p>
      <ActionNote note={note} />
      {reviews.state.status === 'loading' ? <LoadingState /> : null}
      {reviews.state.status === 'failed' ? (
        <FailureNotice failure={reviews.state.failure} onRetry={reviews.reload} />
      ) : null}
      {ready?.rows.length === 0 ? <p className="text-sm text-fg-muted">{copy.empty}</p> : null}
      {ready && ready.rows.length > 0 ? (
        <>
          <ul
            aria-label={copy.title}
            className="m-0 flex list-none flex-col divide-y divide-line border-y border-line p-0"
          >
            {ready.rows.map((review) => (
              <li key={review.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
                <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold text-fg">{review.subjectTitle}</span>
                    <span className="inline-flex items-center gap-1.5">
                      <Stars rating={review.rating} />
                      <span aria-hidden className="text-fg-muted tabular-nums">
                        {copy.rating(review.rating)}
                      </span>
                    </span>
                  </div>
                  <span
                    className={cn(
                      'max-w-[75ch] break-words whitespace-pre-line',
                      review.hiddenAt ? 'text-fg-muted' : 'text-fg',
                    )}
                  >
                    {review.body || copy.noBody}
                  </span>
                  <span className="text-fg-muted">
                    {copy.by(alias(review), showDate(review.createdAt))}
                  </span>
                  {review.hiddenAt && review.hiddenReason ? (
                    <span className="inline-flex items-start gap-1.5 font-semibold text-fg-muted">
                      <EyeOff aria-hidden className="mt-0.5 size-4 shrink-0" />
                      {copy.hiddenOn(showDate(review.hiddenAt), review.hiddenReason)}
                    </span>
                  ) : null}
                </div>
                {review.hiddenAt ? (
                  <Button
                    variant="tint"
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
                    disabled={busy || hiding?.id === review.id}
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
                {hiding?.id === review.id ? (
                  <div className="basis-full">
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
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            total={ready.total}
            pageSize={COURSE_ADMIN_PAGE_SIZE}
            onPage={setPage}
          />
        </>
      ) : null}
    </section>
  );
}

export function ReviewsAdminScreen({
  api = courseAdminApi,
  enabled = isFeatureEnabled('courseReviews'),
}: {
  api?: CourseAdminApi;
  enabled?: boolean;
}) {
  if (!enabled) return null;
  return <ReviewsList api={api} />;
}
