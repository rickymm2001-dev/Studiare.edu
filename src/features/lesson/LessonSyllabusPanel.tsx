// Temario de la unidad en el panel de la clase. Lista las clases de la unidad en su orden, marca la que estás viendo, dice
// cuánto llevas visto de cada una y pone candado a las que no tienes. Una clase con candado sigue siendo un enlace,
// porque lleva a su página donde se compra. Sin acceso a la clase actual este es el único contenido del panel, y si
// ya había apuntes o tarjetas de ella, ofrece abrirlos en Estudio
import { Check, ChevronRight, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { isLessonDone } from '@/engines/lessonCompletion';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { ProgressBar } from '@/ui/components/progress-bar';
import { lessonPath } from '../store/paths';
import type { SyllabusEntry } from '../store/lessonView';
import { PlayMark } from '@/ui/components/play-mark';

const text = lessonLaneText.syllabus;
const myCourses = contentLaneText.myCourses;

/** Lo que el alumno ya tenía de esta clase, para ofrecerlo en Estudio cuando la clase ya no está activa */
export interface ExistingStudy {
  outlineId: string | null;
  deckId: string | null;
  cardCount: number;
}

/** El círculo de la izquierda. Vista, aquí, con candado o su número */
function RowMark({
  entry,
  position,
  seen,
}: {
  entry: SyllabusEntry;
  position: number;
  seen: boolean;
}) {
  const base = 'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold';
  if (entry.locked) {
    return (
      <span aria-hidden className={cn(base, 'bg-muted text-fg-muted')}>
        <Lock className="size-3.5" />
      </span>
    );
  }
  if (entry.current) {
    return (
      <span aria-hidden className={cn(base, 'bg-surface text-heading')}>
        <PlayMark className="size-4" />
      </span>
    );
  }
  if (seen) {
    return (
      <span aria-hidden className={cn(base, 'bg-success text-surface')}>
        <Check className="size-3.5" strokeWidth={3} />
      </span>
    );
  }
  return (
    <span aria-hidden className={cn(base, 'bg-primary-soft text-primary-ink')}>
      {position}
    </span>
  );
}

function SyllabusRow({ entry, position }: { entry: SyllabusEntry; position: number }) {
  const percent = entry.watchedPercent === null ? null : Math.round(entry.watchedPercent);
  // Vista al umbral o marcada a mano. La regla vive en src/engines/lessonCompletion.ts
  const seen = !entry.locked && isLessonDone(entry);
  const marked = !entry.locked && entry.seenMarked;
  const status = entry.current ? text.here : entry.locked ? text.locked : '';
  const facts: string[] = [];
  if (entry.durationSeconds !== null)
    facts.push(contentLaneText.store.duration(entry.durationSeconds));
  return (
    <li
      className={cn(
        // Sin caja propia, porque ya van dentro de una tarjeta. Solo la que estás viendo lleva fondo y borde
        'relative flex min-h-12 items-center gap-3 rounded-md border px-2.5 py-1.5 transition-colors has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-focus',
        entry.current ? 'border-indicator bg-primary-soft' : 'border-transparent hover:bg-muted',
      )}
    >
      <RowMark entry={entry} position={position} seen={seen} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {/* El enlace cubre toda la fila (after:inset-0), así se toca en cualquier parte */}
        <Link
          to={lessonPath(entry.id)}
          aria-current={entry.current ? 'page' : undefined}
          aria-label={text.entryLabel(entry.title, status)}
          className="line-clamp-2 text-sm leading-snug font-medium text-fg after:absolute focus-visible:outline-none after:inset-0 after:content-['']"
        >
          {entry.title}
        </Link>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
          {facts.length > 0 ? <span>{facts.join(' · ')}</span> : null}
          {entry.locked ? (
            <span className="inline-flex items-center gap-1">{text.lockedBadge}</span>
          ) : marked ? (
            // Un solo estado por renglón. Con tu marca ya no importa el porcentaje, y los dos juntos se contradecían
            <span className="font-semibold text-success">{lessonLaneText.seenMark.badge}</span>
          ) : percent !== null && percent > 0 ? (
            <span className={seen ? 'font-semibold text-success' : undefined}>
              {text.watched(percent)}
            </span>
          ) : null}
        </span>
        {!entry.locked && percent !== null && percent > 0 && !seen ? (
          <ProgressBar
            value={percent}
            max={100}
            label={myCourses.watchedLabel(entry.title, percent)}
            className="h-1"
          />
        ) : null}
      </div>
      {entry.current ? (
        <span className="shrink-0 text-xs font-semibold text-primary-ink">{text.hereBadge}</span>
      ) : (
        <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
      )}
    </li>
  );
}

/** La unidad que sigue en el curso, ya con su destino */
export interface NextUnitLink {
  title: string;
  href: string;
  /** false si el alumno no tiene ninguna clase de esa unidad. El enlace lleva entonces a la ficha del curso */
  open: boolean;
}

export function LessonSyllabusPanel({
  courseTitle,
  syllabus,
  existing = null,
  summary = null,
  scroll = false,
  nextUnit = null,
}: {
  courseTitle: string;
  syllabus: readonly SyllabusEntry[];
  existing?: ExistingStudy | null;
  /** La unidad que sigue en el curso. Sin ella esta es la última, o el curso tiene una sola */
  nextUnit?: NextUnitLink | null;
  /** Lo que va debajo del título, como el avance del curso */
  summary?: ReactNode;
  /** Con muchas clases la lista se desplaza sola y no alarga la página */
  scroll?: boolean;
}) {
  const hasLocked = syllabus.some((entry) => entry.locked);
  const hasStudy = existing !== null && (existing.outlineId !== null || existing.cardCount > 0);
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-base font-bold text-heading">{text.title}</h2>
      {summary}
      {syllabus.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : (
        <ol
          aria-label={text.listLabel(courseTitle)}
          className={cn(
            'm-0 flex list-none flex-col gap-0.5 p-0',
            scroll ? 'max-h-[26rem] overflow-y-auto' : null,
          )}
        >
          {syllabus.map((entry, index) => (
            <SyllabusRow key={entry.id} entry={entry} position={index + 1} />
          ))}
        </ol>
      )}
      {nextUnit ? (
        <Link
          to={nextUnit.href}
          // Cierra la lista como un renglón más, con una línea que lo separa de las clases de esta unidad
          className="-mt-1.5 flex min-h-12 items-center justify-between gap-3 border-t border-line px-2.5 pt-1.5 text-sm font-semibold text-primary-ink hover:underline hover:underline-offset-4"
        >
          <span className="min-w-0">
            {nextUnit.open ? text.nextUnit(nextUnit.title) : text.nextUnitInCourse(nextUnit.title)}
          </span>
          <ChevronRight aria-hidden className="size-4 shrink-0" />
        </Link>
      ) : null}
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
