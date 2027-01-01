// Cómo va el curso, a un lado de su contenido. Cuántas clases lleva y en qué van, y cuáles faltan por terminar con su motivo,
// que al tocarlas llevan a su renglón. Todo sale del contenido del curso (courseProgress.ts)
import { ChevronDown, ChevronRight, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { cn } from '@/ui/cn';
import { text } from '../instructorState';
import type { CourseProgress, Share, Unfinished } from './courseProgress';

const copy = text.subject.progress;

/** Cuántas de las que faltan se muestran. Con más, la lista taparía el resto */
const SHOWN = 4;

const SHARE_TONES: Record<Share, string> = {
  published: 'bg-success',
  pending: 'bg-warning',
  draft: 'bg-fg-muted/50',
  hidden: 'bg-line-strong',
};

export function CourseSummaryAside({
  progress,
  needsApproval,
  students,
  studentsPath,
  onGo,
}: {
  progress: CourseProgress;
  needsApproval: boolean;
  /** Los alumnos con acceso, o null si no se sabe */
  students: { count: number; more: boolean } | null;
  studentsPath: string;
  /** Lleva al renglón de esa clase */
  onGo: (lessonId: string, unitId: string) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? progress.unfinished : progress.unfinished.slice(0, SHOWN);
  const rest = progress.unfinished.length - shown.length;
  return (
    <aside
      aria-labelledby="curso-avance"
      className="flex flex-col gap-4 self-start rounded-lg border border-line bg-surface p-5"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id="curso-avance" className="m-0 text-lg font-bold text-heading">
            {copy.title}
          </h2>
          {progress.lessons > 0 ? (
            <span className="text-sm text-fg-muted">{copy.lessons(progress.lessons)}</span>
          ) : null}
        </div>
        {progress.lessons === 0 ? (
          <p className="m-0 text-sm text-fg-muted">
            {needsApproval ? `${copy.empty} ${copy.emptySend}` : copy.empty}
          </p>
        ) : (
          <>
            {/* La barra es adorno. Los números van abajo con su nombre */}
            <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
              {progress.shares.map(({ share, count }) => (
                <span
                  key={share}
                  className={cn('min-w-1.5 rounded-xs', SHARE_TONES[share])}
                  style={{ flexGrow: count, flexBasis: 0 }}
                />
              ))}
            </div>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {progress.shares.map(({ share, count }) => (
                <li key={share} className="flex items-center gap-2 text-sm text-fg">
                  <span
                    aria-hidden
                    className={cn('size-2.5 shrink-0 rounded-full', SHARE_TONES[share])}
                  />
                  <span className="min-w-0 flex-1">{copy.counts[share]}</span>
                  <span className="font-semibold tabular-nums">{count}</span>
                </li>
              ))}
            </ul>
            {/* Aparte y con su línea, porque estas ya van contadas arriba en su estado. Punteado, como su marca en el renglón */}
            {progress.missing > 0 ? (
              <p className="m-0 flex items-center gap-2 border-t border-line pt-2 text-sm text-fg">
                <span
                  aria-hidden
                  className="size-2.5 shrink-0 rounded-full border border-dashed border-warning"
                />
                <span className="min-w-0 flex-1">{copy.missing}</span>
                <span className="font-semibold tabular-nums">{progress.missing}</span>
              </p>
            ) : null}
          </>
        )}
      </div>
      {progress.lessons === 0 ? null : (
        <section
          aria-labelledby="curso-pendientes"
          className="flex flex-col gap-1 border-t border-line pt-4"
        >
          <h3 id="curso-pendientes" className="m-0 text-base font-bold text-heading">
            {copy.unfinished}
          </h3>
          {shown.length === 0 ? (
            <p className="m-0 text-sm text-fg-muted">
              {progress.shares.some(({ share }) => share === 'hidden')
                ? copy.nothingLeft
                : copy.allPublished}
            </p>
          ) : (
            <ul className="m-0 -mx-2 flex list-none flex-col p-0">
              {shown.map(({ lesson, unitId, why }) => (
                <li key={lesson.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onGo(lesson.id, unitId);
                    }}
                    className="flex min-h-touch w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-primary-soft"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold break-words text-fg">
                        {lesson.title}
                      </span>
                      <span className="text-sm text-fg-muted">{whyText(why, needsApproval)}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {progress.unfinished.length > SHOWN ? (
            <button
              type="button"
              aria-expanded={all}
              onClick={() => {
                setAll(!all);
              }}
              className="-mx-2 flex min-h-touch cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm font-semibold text-primary-ink hover:bg-primary-soft"
            >
              <span className="min-w-0 flex-1">{all ? copy.less : copy.more(rest)}</span>
              <ChevronDown aria-hidden className={cn('size-4 shrink-0', all && 'rotate-180')} />
            </button>
          ) : null}
        </section>
      )}
      {students ? (
        <Link
          to={studentsPath}
          className="-mx-2 flex min-h-touch items-center gap-2 rounded-md px-2 text-sm font-semibold text-primary-ink hover:bg-primary-soft"
        >
          <Users aria-hidden className="size-4 shrink-0" />
          {copy.students(students.count, students.more)}
        </Link>
      ) : null}
    </aside>
  );
}

const whyText = (why: Unfinished['why'], needsApproval: boolean) =>
  why === 'missing' || why === 'uploading'
    ? copy.why[why]
    : why === 'pending'
      ? needsApproval
        ? copy.why.pending
        : copy.why.pendingAdmin
      : needsApproval
        ? copy.why.draft
        : copy.why.draftAdmin;
