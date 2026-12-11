// De un apunte de clase a la clase. «Ir a la clase» y los minutos de sus líneas como enlaces a
// /clase/:id?t=&parte= (Clase como centro). Los minutos salen de Outline.moments, ordenados por parte y segundo
import { ExternalLink, PlayCircle } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import type { Outline } from '@/data/schemas/outlines';
import { formatMoment, lessonPath, sortedMoments } from '@/engines/lessonMoments';
import type { OutlineNode } from '@/engines/outline';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import { Button } from '@/ui/components/button';

const text = lessonStudyLaneText.outlines;
const LINE_CLIP = 80;

function lineTexts(nodes: readonly OutlineNode[], into = new Map<string, string>()) {
  for (const node of nodes) {
    into.set(node.id, node.text);
    lineTexts(node.children, into);
  }
  return into;
}

export function OutlineLessonLinks({
  outline,
  nodes,
}: {
  outline: Pick<Outline, 'lesson' | 'moments'>;
  /** Las líneas de ahora, para decir de qué línea es cada minuto */
  nodes: readonly OutlineNode[];
}) {
  const { lesson, moments } = outline;
  const entries = useMemo(() => sortedMoments(moments), [moments]);
  const lines = useMemo(() => lineTexts(nodes), [nodes]);
  if (!lesson) return null;
  const parts = entries.reduce((most, entry) => Math.max(most, entry.moment.part), 1);
  return (
    <div className="flex flex-col gap-2">
      <Button
        asChild
        variant="secondary"
        className="self-start"
      >
        <Link to={lessonPath(lesson.lessonId)} aria-label={text.goToLessonFor(lesson.lessonTitle)}>
          <PlayCircle aria-hidden />
          {text.goToLesson}
        </Link>
      </Button>
      {entries.length > 0 ? (
        <section aria-labelledby="apunte-minutos" className="flex flex-col gap-1">
          <h3 id="apunte-minutos" className="text-sm font-bold text-heading">
            {text.momentsTitle}
          </h3>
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
        </section>
      ) : null}
    </div>
  );
}
