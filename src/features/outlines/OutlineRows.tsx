// Los apuntes en renglones, con las líneas donde aparece lo buscado. Lo usan la lista del ENARM y la de pregrado, cuando
// el alumno busca o elige verla como lista
import { CornerDownRight, FileText } from 'lucide-react';
import { Link } from 'react-router';
import type { Outline } from '@/data/schemas/outlines';
import type { OutlineHit } from '@/engines/outlineSearch';
import { t } from '@/i18n/es-MX';
import { outlineHref } from './outlineNav';
import type { OutlineRow } from './sheetModel';
import { subjectLabel } from './subjectDraft';

/** Las líneas del apunte donde aparece lo buscado. Cada una abre el apunte en esa línea */
function LineHits({ title, hit }: { title: string; hit: OutlineHit }) {
  const text = t.outlines;
  if (hit.lines.length === 0) {
    return hit.titleMatch ? <p className="pl-8 text-sm text-fg-muted">{text.titleMatch}</p> : null;
  }
  return (
    <ul className="flex flex-col gap-0.5 pb-1 pl-8">
      {hit.lines.map((line) => (
        <li key={line.nodeId}>
          <Link
            to={outlineHref(hit.outlineId, { line: line.nodeId })}
            aria-label={text.openLine(title, line.text)}
            className="flex min-h-touch items-start gap-2 rounded-md px-1 py-2 text-sm hover:bg-muted"
          >
            <CornerDownRight aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-muted" />
            <span className="min-w-0 flex-1 break-words">
              {line.path.length > 0 ? (
                <span className="block text-xs text-fg-muted">{line.path.join(' › ')}</span>
              ) : null}
              <span className="block">{line.text}</span>
            </span>
          </Link>
        </li>
      ))}
      {hit.lineCount > hit.lines.length ? (
        <li className="px-1 text-sm text-fg-muted">
          {text.moreLines(hit.lineCount - hit.lines.length)}
        </li>
      ) : null}
    </ul>
  );
}

const labelOf = (outline: Outline) => (outline.subject ? subjectLabel(outline.subject) : '');

export function OutlineRows({
  rows,
  hits,
  detailOf = labelOf,
}: {
  rows: readonly OutlineRow[];
  hits: ReadonlyMap<string, OutlineHit>;
  /** Lo que se lee después de las líneas y las tarjetas. Vacío no pinta nada */
  detailOf?: (outline: Outline) => string;
}) {
  const text = t.outlines;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {rows.map(({ outline, lines, cards }) => {
        const hit = hits.get(outline.id);
        const detail = detailOf(outline);
        return (
          <li key={outline.id} className="flex flex-col gap-1 py-1">
            <Link
              to={outlineHref(outline.id)}
              aria-label={text.open(outline.title)}
              className="flex min-h-touch items-center gap-3 rounded-md py-2 hover:bg-muted"
            >
              <FileText aria-hidden className="size-5 shrink-0 text-fg-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{outline.title}</span>
                <span className="block text-sm text-fg-muted">
                  {text.summary(lines, cards)}
                  {detail === '' ? '' : ` · ${detail}`}
                </span>
              </span>
            </Link>
            {hit ? <LineHits title={outline.title} hit={hit} /> : null}
          </li>
        );
      })}
    </ul>
  );
}
