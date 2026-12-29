// La pestaña Mis dudas de la clase (lámina 11 del PPT de vistas). La carpeta con las dudas que el alumno guardó en este
// curso, agrupadas por clase, con su minuto para volver al video, y el botón para mandarlas todas juntas a su instructor
// por WhatsApp. Lo ya enviado se queda con su etiqueta hasta que el alumno lo quita o lo regresa a pendiente
import { Trash2 } from 'lucide-react';
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { WhatsAppIcon } from '../support/WhatsAppIcon';
import { useLessonClock } from '../video/useLessonClock';
import { groupDoubts, markDoubtPending, pendingDoubts, removeDoubt, useDoubts } from './doubts';
import { MomentButton } from './MomentButton';
import { sendDoubts } from './sendDoubts';
import type { LessonSupportStatus } from './useLessonSupport';

const text = lessonLaneText.doubts;

export function LessonDoubtsPanel({
  userId,
  subjectSlug,
  lessonId,
  lessonTitle,
  support,
  supportStatus,
  onRetrySupport,
}: {
  userId: string;
  subjectSlug: string;
  lessonId: string;
  lessonTitle: string;
  /** null si el curso no tiene WhatsApp con el instructor para este alumno, o si todavía no se sabe */
  support: MySubjectSupport | null;
  /**
   * Cómo va la pregunta por el WhatsApp del curso, cuando no hay support. loading es que todavía no llega, y error que
   * no se pudo preguntar. Sin él, no tener support es que el curso no lo tiene
   */
  supportStatus?: LessonSupportStatus;
  /** Vuelve a preguntar, para el estado de error */
  onRetrySupport?: () => void;
}) {
  const clock = useLessonClock();
  const doubts = useDoubts(userId);
  const groups = groupDoubts(doubts, subjectSlug, lessonId);
  const pending = pendingDoubts(doubts, subjectSlug).length;

  return (
    <section aria-labelledby="clase-mis-dudas" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="clase-mis-dudas" className="m-0 text-base font-bold text-heading">
          {text.title}
        </h2>
        <p className="m-0 text-sm text-fg-muted">{text.intro}</p>
      </div>
      {support ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              sendDoubts({ userId, support, lessonId, lessonTitle, now: clock.now() });
            }}
          >
            <WhatsAppIcon aria-hidden className="size-4" />
            {pending > 0 ? text.sendAll(pending) : text.sendNone}
          </Button>
        </div>
      ) : supportStatus === 'loading' ? (
        <p role="status" className="m-0 text-sm text-fg-muted">
          {text.supportLoading}
        </p>
      ) : supportStatus === 'error' ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="m-0 text-sm text-fg-muted">
            {text.supportError}
          </p>
          {onRetrySupport ? (
            <Button type="button" variant="secondary" size="sm" onClick={onRetrySupport}>
              {text.supportRetry}
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="m-0 text-sm text-fg-muted">{text.noSupport}</p>
      )}
      {groups.length === 0 ? (
        <p className="m-0 rounded-lg border border-dashed border-line-strong px-3 py-4 text-sm text-fg-muted">
          {text.empty}
        </p>
      ) : (
        groups.map((group) => (
          <section
            key={group.lessonId}
            aria-label={text.lessonLabel(group.lessonTitle)}
            className="flex flex-col gap-1.5"
          >
            <h3 className="m-0 text-xs font-semibold tracking-wide text-primary-ink uppercase">
              {group.lessonId === lessonId ? text.thisLesson : group.lessonTitle}
            </h3>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {group.doubts.map((doubt) => (
                <li
                  key={doubt.id}
                  className="flex items-start gap-2 rounded-lg border border-line bg-surface px-3 py-2"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <p className="m-0 text-sm break-words text-fg">{doubt.text}</p>
                    <div className="flex flex-wrap items-center gap-2 empty:hidden">
                      {doubt.moment && group.lessonId === lessonId ? (
                        <MomentButton
                          moment={doubt.moment}
                          canSeek={clock.available}
                          onSeek={(moment) => {
                            clock.seek(moment);
                          }}
                        />
                      ) : null}
                      {doubt.sentAt !== null ? (
                        <>
                          <Badge variant="success">{text.sent}</Badge>
                          <button
                            type="button"
                            aria-label={text.markPendingLabel(doubt.text)}
                            className="inline-flex min-h-6 items-center rounded-sm text-xs text-primary-ink underline underline-offset-4 max-lg:min-h-11"
                            onClick={() => {
                              markDoubtPending(userId, doubt.id);
                            }}
                          >
                            {text.markPending}
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={text.removeLabel(doubt.text)}
                    title={text.remove}
                    className="-my-1 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-panel hover:text-danger"
                    onClick={() => {
                      removeDoubt(userId, doubt.id);
                    }}
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <p className="m-0 text-xs text-fg-muted">{text.localNote}</p>
    </section>
  );
}
