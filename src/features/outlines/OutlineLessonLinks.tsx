// De un apunte de clase a la clase. «Ir a la clase» y los minutos de sus líneas como enlaces a
// /clase/:id?t=&parte= (Clase como centro). Los minutos salen de Outline.moments, ordenados por parte y segundo
import { ExternalLink } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import type { Outline } from '@/data/schemas/outlines';
import {
  formatMoment,
  lessonPath,
  sortedMoments,
  type LessonMoment,
} from '@/engines/lessonMoments';
import type { OutlineNode } from '@/engines/outline';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import { Button } from '@/ui/components/button';
import { PlayMark } from '@/ui/components/play-mark';
import { lineTexts } from './sheetModel';

const text = lessonStudyLaneText.outlines;
const LINE_CLIP = 80;

type LessonOutline = Pick<Outline, 'lesson' | 'moments'>;

export function OutlineLessonLinks({
  outline,
  nodes,
}: {
  outline: LessonOutline;
  /** Las líneas de ahora, para decir de qué línea es cada minuto */
  nodes: readonly OutlineNode[];
}) {
  if (!outline.lesson) return null;
  return (
    <div className="flex flex-col gap-2">
      <LessonLink lesson={outline.lesson} />
      {Object.keys(outline.moments ?? {}).length > 0 ? (
        <section aria-labelledby="apunte-minutos" className="flex flex-col gap-1">
          <h3 id="apunte-minutos" className="text-sm font-bold text-heading">
            {text.momentsTitle}
          </h3>
          <LessonMoments outline={outline} nodes={nodes} />
        </section>
      ) : null}
    </div>
  );
}

/** El botón a la clase de donde salió el apunte */
export function LessonLink({ lesson }: { lesson: NonNullable<Outline['lesson']> }) {
  return (
    <Button asChild variant="secondary" className="self-start">
      <Link to={lessonPath(lesson.lessonId)} aria-label={text.goToLessonFor(lesson.lessonTitle)}>
        <PlayMark />
        {text.goToLesson}
      </Link>
    </Button>
  );
}

/** Los minutos marcados, en el orden de la clase */
export function LessonMoments({
  outline: { lesson, moments },
  nodes,
}: {
  outline: LessonOutline;
  nodes: readonly OutlineNode[];
}) {
  const entries = useMemo(() => sortedMoments(moments), [moments]);
  const lines = useMemo(() => lineTexts(nodes), [nodes]);
  if (!lesson) return null;
  const parts = entries.reduce((most, entry) => Math.max(most, entry.moment.part), 1);
  return (
    <>
      <p className="text-sm text-fg-muted">{text.momentsHint}</p>
      <ul className="m-0 flex list-none flex-col p-0">
        {entries.map(({ nodeId, moment }) => {
          const clock = formatMoment(moment, parts);
          const line = (lines.get(nodeId) ?? '').trim().slice(0, LINE_CLIP);
          return (
            <li key={nodeId}>
              <Link
                to={lessonPath(lesson.lessonId, moment)}
                aria-label={text.momentLink(clock, line)}
                className="flex min-h-touch items-center gap-2 rounded-md px-1 py-2 text-sm hover:bg-muted"
              >
                <ExternalLink aria-hidden className="size-4 shrink-0 text-fg-muted" />
                <span className="shrink-0 font-semibold tabular-nums">{clock}</span>
                <span className="min-w-0 flex-1 break-words text-fg-muted">
                  {line === '' ? text.momentLineMissing : line}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** El minuto de una línea, junto a ella en el editor. Lleva a la clase justo ahí */
export function LineMoment({
  lessonId,
  moment,
  line,
}: {
  lessonId: string;
  moment: LessonMoment;
  line: string;
}) {
  // La parte se dice en el nombre. A la vista solo cabe el minuto
  const name = text.momentLink(formatMoment(moment, moment.part), line.trim().slice(0, LINE_CLIP));
  return (
    <Link
      to={lessonPath(lessonId, moment)}
      aria-label={name}
      title={name}
      className="relative inline-flex h-7 min-w-11 items-center justify-center rounded-full border border-line-strong bg-surface px-2 text-xs font-semibold text-primary-ink tabular-nums before:absolute before:inset-x-0 before:-inset-y-2 before:content-[''] hover:bg-primary-soft"
    >
      {formatMoment(moment)}
    </Link>
  );
}
