// La lista de apuntes del alumno, con su búsqueda y el formulario para crear uno. Desde aquí se
// abre un apunte en el editor. Cada apunte dice cuántas líneas tiene y cuántas tarjetas da.
//
// La búsqueda recorre los títulos y todas las líneas de todos los apuntes, sin importar acentos ni
// mayúsculas, y muestra las líneas que coinciden. Abrir una deja el cursor en esa línea (B6).
//
// Solo para leer (pregrado sin curso activo) la lista y la búsqueda siguen, y no se ofrece crear un apunte.
import { useMemo, useState } from 'react';
import type { Deck } from '@/data/schemas/decks';
import type { Outline } from '@/data/schemas/outlines';
import { freeSubjects } from '@/engines/outline';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import { Card } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import { EmptyState } from '@/ui/states/states';
import type { ReadySession } from '../shared/RequireSession';
import { NewOutline } from './NewOutline';
import { OutlineRows } from './OutlineRows';
import { outlineRows, type OutlineRow } from './sheetModel';
import { useOutlineSearch } from './useOutlineSearch';

const lessonText = lessonStudyLaneText.outlines;

export function OutlinesList({
  session,
  outlines,
  decks,
  readOnly = false,
}: {
  session: ReadySession;
  outlines: readonly Outline[];
  decks: readonly Deck[];
  /** Solo para leer, sin curso activo en pregrado. No se ofrece crear un apunte */
  readOnly?: boolean;
}) {
  const text = t.outlines;
  const [query, setQuery] = useState('');
  const suggestions = useMemo(() => freeSubjects(outlines), [outlines]);

  const rows = useMemo(() => outlineRows(outlines), [outlines]);
  const { searching, hits } = useOutlineSearch(outlines, query);
  const shown = searching ? rows.filter((row) => hits.has(row.outline.id)) : rows;
  // Los que vienen de una clase se agrupan por curso, y los demás quedan en Sueltos. El orden de adentro
  // sigue siendo el más reciente primero, y los cursos van del que se tocó más reciente al más antiguo
  const { groups, loose } = useMemo(() => groupByCourse(shown), [shown]);

  return (
    <div className="flex flex-col gap-4">
      {readOnly ? null : <NewOutline session={session} decks={decks} suggestions={suggestions} />}

      {outlines.length === 0 ? (
        <EmptyState
          title={text.listTitle}
          description={readOnly ? contentLaneText.toolsLock.readOnly.apuntes.empty : text.empty}
        />
      ) : (
        <Card aria-label={text.listTitle}>
          <TextField
            label={text.search}
            hint={text.searchHint}
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
          {searching ? (
            <p role="status" className="mt-3 text-sm text-fg-muted">
              {shown.length === 0 ? text.noMatches : text.searchResults(shown.length)}
            </p>
          ) : null}
          {groups.length > 0 ? (
            <div className="mt-3 flex flex-col gap-4">
              {groups.map((group) => (
                <section
                  key={group.key}
                  aria-label={lessonText.courseGroupLabel(group.title)}
                  className="flex flex-col"
                >
                  <h3 className="text-sm font-bold text-heading">{group.title}</h3>
                  <OutlineRows rows={group.rows} hits={hits} />
                </section>
              ))}
              {loose.length > 0 ? (
                <section aria-label={lessonText.looseTitle} className="flex flex-col">
                  <h3 className="text-sm font-bold text-heading">{lessonText.looseTitle}</h3>
                  <OutlineRows rows={loose} hits={hits} />
                </section>
              ) : null}
            </div>
          ) : loose.length > 0 ? (
            <div className="mt-3">
              <OutlineRows rows={loose} hits={hits} />
            </div>
          ) : null}
        </Card>
      )}
    </div>
  );
}

function groupByCourse(rows: readonly OutlineRow[]): {
  groups: { key: string; title: string; rows: OutlineRow[] }[];
  loose: OutlineRow[];
} {
  const groups = new Map<string, { key: string; title: string; rows: OutlineRow[] }>();
  const loose: OutlineRow[] = [];
  for (const row of rows) {
    const lesson = row.outline.lesson;
    if (!lesson) {
      loose.push(row);
      continue;
    }
    const found = groups.get(lesson.blockId);
    if (found) found.rows.push(row);
    else
      groups.set(lesson.blockId, { key: lesson.blockId, title: lesson.courseTitle, rows: [row] });
  }
  // Las filas ya vienen de la más reciente a la más antigua, así que el primer apunte de cada grupo manda
  return { groups: [...groups.values()], loose };
}
