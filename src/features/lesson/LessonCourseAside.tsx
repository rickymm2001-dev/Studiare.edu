// Lo que sigue y el temario, para la clase con acceso. Arriba la tarjeta de la siguiente clase, en marino, con un
// solo botón para seguir. Si es la última, invita a repasar. Debajo el temario del curso con cuánto llevas visto
// del curso completo. En computadora va a la derecha de los cuestionarios, y en el teléfono es la pestaña Temario
import { ArrowRight, Lock, PartyPopper } from 'lucide-react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { ProgressBar } from '@/ui/components/progress-bar';
import { lessonPath } from '../store/paths';
import type { LessonPage, SyllabusEntry } from '../store/lessonView';
import { LessonSyllabusPanel } from './LessonSyllabusPanel';

const text = lessonLaneText;
const store = contentLaneText.store;

/** Una clase cuenta como vista desde el 90 % */
export const WATCHED_AT = 90;

export function NextUp({ page, className }: { page: LessonPage; className?: string }) {
  const next = page.next;
  const nextEntry = next ? page.syllabus.find((entry) => entry.id === next.id) : undefined;
  if (!next) {
    return (
      <section
        aria-labelledby="clase-ultima"
        className={cn(
          'flex flex-col gap-2 rounded-xl border border-line bg-primary-soft p-4',
          className,
        )}
      >
        <PartyPopper aria-hidden className="size-6 text-primary-ink" />
        <h2 id="clase-ultima" className="text-base font-bold text-heading">
          {text.nextUp.lastTitle}
        </h2>
        <p className="text-sm text-fg-muted">{text.nextUp.lastBody}</p>
        <Link
          to={screenPath('review')}
          className="inline-flex min-h-11 items-center gap-1.5 self-start font-semibold text-primary-ink underline underline-offset-4"
        >
          {text.nextUp.review}
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      </section>
    );
  }
  return (
    <Link
      to={lessonPath(next.id)}
      rel="next"
      className={cn(
        'group flex flex-col gap-1 rounded-xl border border-line border-l-4 border-l-indicator bg-surface p-4 transition-[transform,border-color] hover:-translate-y-0.5 hover:border-indicator focus-visible:outline-offset-4',
        className,
      )}
    >
      <span className="text-xs font-semibold tracking-wide text-primary-ink uppercase">
        {text.nextUp.title}
      </span>
      <span className="text-base leading-snug font-bold text-heading">{next.title}</span>
      {nextEntry?.durationSeconds != null ? (
        <span className="text-sm text-fg-muted">{store.duration(nextEntry.durationSeconds)}</span>
      ) : null}
      {nextEntry?.locked ? (
        <span className="inline-flex items-center gap-1.5 text-sm text-fg-muted">
          <Lock aria-hidden className="size-3.5" />
          {text.nextUp.locked}
        </span>
      ) : null}
      <span className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-primary-ink">
        {text.nextUp.action}
        <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}

export function CourseProgress({ syllabus }: { syllabus: readonly SyllabusEntry[] }) {
  const open = syllabus.filter((entry) => !entry.locked);
  const watched = open.filter((entry) => (entry.watchedPercent ?? 0) >= WATCHED_AT).length;
  if (open.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-semibold text-fg">{text.syllabusSummary(watched, open.length)}</p>
      <ProgressBar
        value={watched}
        max={open.length}
        label={text.syllabusSummaryLabel(watched, open.length)}
      />
    </div>
  );
}

export function LessonCourseAside({
  page,
  syllabus,
  className,
}: {
  page: LessonPage;
  /** El temario con lo visto en este dispositivo ya sumado */
  syllabus: readonly SyllabusEntry[];
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-4', className)}>
      <NextUp page={page} />
      <aside
        aria-label={text.syllabus.title}
        className="rounded-xl border border-line bg-surface p-4"
      >
        <LessonSyllabusPanel
          courseTitle={page.blockTitle}
          syllabus={syllabus}
          summary={<CourseProgress syllabus={syllabus} />}
          scroll
        />
      </aside>
    </div>
  );
}
