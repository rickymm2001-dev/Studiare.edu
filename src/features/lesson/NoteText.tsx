// Una línea del apunte como se lee y no como se escribe. La pregunta en negritas, una flecha y la respuesta, el hueco
// subrayado y las etiquetas al final. Las marcas solo se ven al editarla
import { ArrowDown, ArrowLeftRight, ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { parseCloze, type ClozeNode } from '@/engines/cloze';
import { parseLine, type ParsedLine } from '@/engines/outline';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';

const text = lessonStudyPanelText.timeline;
const ARROW = 'mx-1 inline size-3.5 shrink-0 align-[-0.15em] text-fg-muted';

function cloze(nodes: readonly ClozeNode[], path = ''): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${path}${String(index)}`;
    if (node.kind === 'text') return node.text;
    return (
      <span key={key} className="border-b-2 border-indicator font-semibold text-heading">
        {cloze(node.children, `${key}.`)}
      </span>
    );
  });
}

function body(line: ParsedLine): ReactNode {
  const { mark } = line;
  switch (mark.type) {
    case 'none':
      return line.plain;
    case 'cloze':
      return cloze(parseCloze(mark.text).nodes);
    case 'multiline':
      return (
        <>
          <b className="font-bold text-heading">{mark.front}</b>
          <ArrowDown aria-hidden className={ARROW} />
          <span className="sr-only">, {text.answerBelow}</span>
        </>
      );
    default: {
      const [front, back] =
        mark.type === 'backward' ? [mark.right, mark.left] : [mark.left, mark.right];
      const Arrow = mark.type === 'both' ? ArrowLeftRight : ArrowRight;
      return (
        <>
          <b className="font-bold text-heading">{front}</b>
          <Arrow aria-hidden className={ARROW} />
          <span className="sr-only">
            , {text.answerIs}
            {mark.type === 'both' ? ` ${text.bothWays}` : null}{' '}
          </span>
          {back}
        </>
      );
    }
  }
}

export function NoteText({ value }: { value: string }) {
  const line = parseLine(value);
  return (
    <>
      {body(line)}
      {line.tags.map((tag) => (
        <span key={tag} className="ml-1.5 text-sm font-medium text-fg-muted">
          #{tag}
        </span>
      ))}
    </>
  );
}
