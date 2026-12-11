// Temario del curso en el panel de la clase. Lista las clases del bloque en su orden, marca la que estás viendo, dice
// cuánto llevas visto de cada una y pone candado a las que no tienes. Una clase con candado sigue siendo un enlace,
// porque lleva a su página donde se compra. Sin acceso a la clase actual este es el único contenido del panel, y si
// ya había apuntes o tarjetas de ella, ofrece abrirlos en Estudio
import { ChevronRight, Lock } from 'lucide-react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { ProgressBar } from '@/ui/components/progress-bar';
import { lessonPath } from '../store/paths';
import type { SyllabusEntry } from '../store/lessonView';

const text = lessonLaneText.syllabus;
const myCourses = contentLaneText.myCourses;

/** Lo que el alumno ya tenía de esta clase, para ofrecerlo en Estudio cuando la clase ya no está activa */
export interface ExistingStudy {
  outlineId: string | null;
  deckId: string | null;
  cardCount: number;
}

function SyllabusRow({ entry }: { entry: SyllabusEntry }) {
  const percent = entry.watchedPercent === null ? null : Math.round(entry.watchedPercent);
  const status = entry.current ? text.here : entry.locked ? text.locked : '';
  return (
    <li
      className={cn(
        'relative flex flex-col gap-1.5 rounded-md border p-3 transition-colors',
        entry.current ? 'border-indicator bg-primary-soft' : 'border-line hover:bg-panel',
      )}
    >
      <div className="flex items-center gap-2">
        {/* El enlace cubre toda la fila (after:inset-0), así se toca en cualquier parte */}
        <Link
          to={lessonPath(entry.id)}
          aria-current={entry.current ? 'page' : undefined}
          aria-label={text.entryLabel(entry.title, status)}
          className="inline-flex min-h-11 min-w-0 flex-1 items-center text-sm font-medium text-fg after:absolute after:inset-0 after:content-['']"
        >
          {entry.title}
        </Link>
        {entry.locked ? (
          <span className="flex shrink-0 items-center gap-1 text-xs text-fg-muted">
            <Lock aria-hidden className="size-4" />
            {text.lockedBadge}
          </span>
        ) : percent !== null ? (
          <span className="shrink-0 text-xs text-fg-muted">{text.watched(percent)}</span>
        ) : null}
        {entry.current ? (
          <span className="shrink-0 text-xs font-semibold text-primary-ink">{text.hereBadge}</span>
        ) : (
          <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
        )}
      </div>
      {entry.durationSeconds !== null ? (
        <span className="text-xs text-fg-muted">
          {contentLaneText.store.duration(entry.durationSeconds)}
        </span>
      ) : null}
      {!entry.locked && percent !== null ? (
        <ProgressBar
          value={percent}
          max={100}
          label={myCourses.watchedLabel(entry.title, percent)}
        />
      ) : null}
    </li>
  );
}

export function LessonSyllabusPanel({
  courseTitle,
  syllabus,
  existing = null,
}: {
  courseTitle: string;
  syllabus: readonly SyllabusEntry[];
  existing?: ExistingStudy | null;
}) {
  const hasLocked = syllabus.some((entry) => entry.locked);
  const hasStudy = existing !== null && (existing.outlineId !== null || existing.cardCount > 0);
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-bold text-heading">{text.title}</h2>
      {syllabus.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : (
        <ol
          aria-label={text.listLabel(courseTitle)}
          className="m-0 flex list-none flex-col gap-2 p-0"
        >
          {syllabus.map((entry) => (
            <SyllabusRow key={entry.id} entry={entry} />
          ))}
        </ol>
      )}
      {hasLocked ? <p className="text-sm text-fg-muted">{text.lockedHint}</p> : null}
      {hasStudy ? (
        <section aria-labelledby="clase-estudio-previo" className="flex flex-col gap-2">
          <h3 id="clase-estudio-previo" className="font-semibold text-fg">
            {text.study.title}
          </h3>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {existing.outlineId !== null ? (
              <li>
                <Link
                  to={`${screenPath('outlines')}?apunte=${encodeURIComponent(existing.outlineId)}`}
                  className="inline-flex min-h-11 items-center font-semibold text-primary-ink underline underline-offset-4"
                >
                  {text.study.notes}
                </Link>
              </li>
            ) : null}
            {existing.cardCount > 0 ? (
              <li>
                <Link
                  to={screenPath('decks')}
                  className="inline-flex min-h-11 items-center font-semibold text-primary-ink underline underline-offset-4"
                >
                  {text.study.cards(existing.cardCount)}
                </Link>
              </li>
            ) : null}
          </ul>
          <p className="text-sm text-fg-muted">{text.study.hint}</p>
        </section>
      ) : null}
    </div>
  );
}
