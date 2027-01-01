// Un apunte como hoja. Mide lo mismo tenga lo que tenga, 136 px, para que quepan muchas a la vez (comentario de Ricardo del
// 31 de diciembre de 2026). Enseña su materia, sus dos primeras líneas, cuánto lleva y cuándo se tocó. Lo que no cabe se
// corta con puntos y no con un desvanecido, porque la app no usa degradados
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { t } from '@/i18n/es-MX';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import { outlinesViewText as text } from '@/i18n/lanes/outlinesView';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import { outlineHref } from './outlineNav';
import {
  folderKeyOf,
  folderNameOf,
  folderTone,
  previewLines,
  touchedAt,
  touchedLabel,
  type OutlineRow,
} from './sheetModel';

const PREVIEW_LINES = 2;

export function OutlineSheet({ row }: { row: OutlineRow }) {
  const { outline, lines, cards } = row;
  const preview = previewLines(outline.nodes, PREVIEW_LINES);
  const tone = folderTone(folderKeyOf(outline));
  return (
    <Link
      to={outlineHref(outline.id)}
      aria-label={t.outlines.open(outline.title)}
      className="card-lift flex h-34 flex-col gap-1 overflow-hidden rounded-md border border-line bg-surface p-3 text-sm"
    >
      <span className="truncate text-base font-bold text-heading">{outline.title}</span>
      <span className="flex min-w-0 items-center gap-1.5 text-fg-muted">
        <span
          aria-hidden
          className={cn('size-2 shrink-0 rounded-full', SUBJECT_TONE_CLASSES[tone].solid)}
        />
        <span className="truncate">
          {folderNameOf(outline) || lessonStudyLaneText.outlines.looseTitle}
        </span>
      </span>
      <span className="flex min-h-0 flex-1 flex-col pt-0.5">
        {preview.length === 0 ? (
          <span className="text-fg-muted">{text.noText}</span>
        ) : (
          preview.map((line) => (
            <span key={line.id} className="truncate text-fg">
              {line.strong === '' ? null : <strong className="font-semibold">{line.strong}</strong>}
              {line.strong !== '' && line.rest !== '' ? (
                <>
                  <span className="sr-only">{text.previewJoin}</span>
                  <ArrowRight aria-hidden className="mx-1 inline size-3 text-fg-muted" />
                </>
              ) : null}
              {line.rest}
            </span>
          ))
        )}
      </span>
      <span className="flex items-baseline justify-between gap-2 text-xs text-fg-muted tabular-nums">
        <span className="truncate">{t.outlines.summary(lines, cards)}</span>
        <time dateTime={touchedAt(outline)} className="shrink-0">
          {touchedLabel(touchedAt(outline), text)}
        </time>
      </span>
    </Link>
  );
}
