// Las respuestas de la encuesta de exalumnos, en Administración. Se leen las que esperan, se publican en sus materias con
// un clic o se apartan sin publicar, y se borran si la persona lo pide. El correo solo se ve aquí
import { useCallback, useState } from 'react';
import { alumniReviewsApi } from '@/data/alumniReviews/api';
import {
  ALUMNI_ADMIN_PAGE_SIZE,
  ALUMNI_STATUSES,
  type AdminAlumniReview,
  type AlumniAdminResult,
  type AlumniReviewsApi,
  type AlumniStatus,
} from '@/data/alumniReviews/alumniReviews';
import { ActionNote, ConfirmPanel, Pager } from '@/features/admin/CourseAdminShared';
import { useActionNote } from '@/features/admin/courseAdminState';
import { useLoaded } from '@/features/store/useLoaded';
import { alumniLaneText } from '@/i18n/lanes/alumniReviews';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { FilterChip } from '@/ui/components/filter-chip';
import { LoadingState } from '@/ui/states/states';
import { Stars } from './Stars';
import { teacherNames } from './teacherNames';

const text = alumniLaneText.admin;

export function AlumniReviewsAdmin({
  api = alumniReviewsApi,
  onChanged,
}: {
  api?: Pick<AlumniReviewsApi, 'adminList' | 'setStatus' | 'remove'>;
  /** Después de publicar, apartar o borrar */
  onChanged?: () => void;
}) {
  const [status, setStatus] = useState<AlumniStatus>('pending');
  const [page, setPage] = useState(0);
  const load = useCallback(() => api.adminList(status, page), [api, status, page]);
  const { state, retry } = useLoaded(load);
  const [removing, setRemoving] = useState<AdminAlumniReview | null>(null);
  const [busy, setBusy] = useState(false);
  const { note, setNote } = useActionNote();

  const list = state.status === 'ready' && state.value.ok ? state.value.value : null;
  const failed =
    state.status === 'error'
      ? text.failures.unknown
      : state.status === 'ready' && !state.value.ok
        ? text.failures[state.value.reason]
        : null;

  const act = async (run: () => Promise<AlumniAdminResult<boolean>>, done: string) => {
    setBusy(true);
    const result = await run();
    setBusy(false);
    setRemoving(null);
    if (!result.ok) {
      setNote({ kind: 'error', text: text.failures[result.reason] });
      return;
    }
    setNote({ kind: 'ok', text: done });
    // Con la última de la página ya resuelta, la página quedaría vacía
    if (list?.rows.length === 1 && page > 0) setPage(page - 1);
    else retry();
    onChanged?.();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label={text.filterLabel} className="flex flex-wrap gap-2">
          {ALUMNI_STATUSES.map((value) => (
            <FilterChip
              key={value}
              pressed={status === value}
              count={status === value && list && list.total > 0 ? list.total : undefined}
              onPressedChange={() => {
                if (status === value) return;
                setStatus(value);
                setPage(0);
                setRemoving(null);
                setNote(null);
              }}
            >
              {text.statuses[value]}
            </FilterChip>
          ))}
        </div>
        <p className="m-0 text-sm text-fg-muted">{text.intro}</p>
      </div>
      <ActionNote note={note} />
      {state.status === 'loading' ? <LoadingState label={text.loading} /> : null}
      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">
            {failed}
          </p>
          <Button variant="secondary" size="sm" onClick={retry}>
            {text.retry}
          </Button>
        </div>
      ) : null}
      {list?.rows.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{text.empty[status]}</p>
      ) : null}
      {list && list.rows.length > 0 ? (
        <>
          <ul
            aria-label={text.statuses[status]}
            className="m-0 flex list-none flex-col divide-y divide-line border-y border-line p-0"
          >
            {/* La misma forma que Reseñas, el texto a la izquierda y las acciones a la derecha, que bajan en el teléfono */}
            {list.rows.map((review) => (
              <li
                key={review.id}
                className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3 text-sm"
              >
                <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-base font-semibold break-words text-fg">
                      {review.name}
                    </span>
                    <Stars rating={review.rating} />
                    {review.research ? <Badge>{text.research}</Badge> : null}
                  </div>
                  <p className="m-0 max-w-[75ch] text-base break-words whitespace-pre-line text-fg">
                    {review.body}
                  </p>
                  <div className="flex flex-wrap gap-x-4 break-words text-fg-muted">
                    <span>{review.subjects.join(', ')}</span>
                    {/* Quien no marcó con quién tomó clases no deja la frase a medias */}
                    {review.teachers.length > 0 ? (
                      <span>
                        {alumniLaneText.course.withTeachers(teacherNames(review.teachers))}
                      </span>
                    ) : null}
                    <span className="break-all">{review.email ?? text.noEmail}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {review.status !== 'published' ? (
                    <Button
                      variant="tint"
                      size="sm"
                      disabled={busy}
                      aria-label={text.publishFor(review.name)}
                      onClick={() =>
                        void act(
                          () => api.setStatus(review.id, 'published'),
                          text.published(review.name),
                        )
                      }
                    >
                      {text.publish}
                    </Button>
                  ) : null}
                  {review.status !== 'hidden' ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      aria-label={text.hideFor(review.name)}
                      onClick={() =>
                        void act(() => api.setStatus(review.id, 'hidden'), text.hidden(review.name))
                      }
                    >
                      {text.hide}
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    aria-label={text.removeFor(review.name)}
                    onClick={() => {
                      setNote(null);
                      setRemoving(review);
                    }}
                  >
                    {text.remove}
                  </Button>
                </div>
                {removing?.id === review.id ? (
                  <div className="basis-full">
                    <ConfirmPanel
                      title={text.removeTitle(removing.name)}
                      body={text.removeBody}
                      confirmLabel={text.removeConfirm}
                      busy={busy}
                      onConfirm={() =>
                        void act(() => api.remove(removing.id), text.removed(removing.name))
                      }
                      onCancel={() => {
                        setRemoving(null);
                      }}
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            total={list.total}
            pageSize={ALUMNI_ADMIN_PAGE_SIZE}
            onPage={setPage}
          />
        </>
      ) : null}
    </div>
  );
}
