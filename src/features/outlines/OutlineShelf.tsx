// La lista de apuntes de pregrado (maqueta de interiores, 31 de diciembre de 2026). Las carpetas a un lado y los apuntes en
// hojas cortas, cuatro por renglón a 1440 px. La búsqueda recorre títulos y líneas de todos los apuntes, sin importar la
// carpeta, y sus resultados salen en renglones, con las líneas donde aparece lo buscado. La carpeta va en la dirección,
// así al volver de un apunte sigue puesta.
//
// Solo para leer, sin curso activo, la lista, las carpetas y la búsqueda siguen y no se ofrece crear nada
import { CircleHelp, Plus, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { track } from '@/data/analytics/catalog';
import { useDataApi } from '@/data/context';
import { newId } from '@/data/ids';
import type { Deck } from '@/data/schemas/decks';
import type { Outline } from '@/data/schemas/outlines';
import { createOutline } from '@/data/usecases/outlines';
import { freeSubjects } from '@/engines/outline';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { outlinesViewText as text } from '@/i18n/lanes/outlinesView';
import { Button } from '@/ui/components/button';
import { fieldControl } from '@/ui/components/field';
import { SegmentedControl } from '@/ui/components/segmented';
import { cn } from '@/ui/cn';
import { EmptyState } from '@/ui/states/states';
import type { ReadySession } from '../shared/RequireSession';
import { NewOutlineDrawer } from './NewOutlineDrawer';
import { OutlineFolders } from './OutlineFolders';
import { guideHref, outlineHref } from './outlineNav';
import { OutlineRows } from './OutlineRows';
import { OutlineSheet } from './OutlineSheet';
import { folderNameOf, outlineFolders, outlineRows, resumeLine } from './sheetModel';
import { readSheetView, writeSheetView, type SheetView } from './sheetView';
import { useOutlineSearch } from './useOutlineSearch';

const NO_HITS = new Map<string, never>();

export function OutlineShelf({
  session,
  outlines,
  decks,
  readOnly = false,
  barSlot,
}: {
  session: ReadySession;
  outlines: readonly Outline[];
  decks: readonly Deck[];
  readOnly?: boolean;
  /** El lugar junto a las pestañas de Estudio, donde va el buscador con sus botones. null mientras se monta. Sin él van aquí */
  barSlot?: HTMLElement | null;
}) {
  const api = useDataApi();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<SheetView>(readSheetView);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const rows = useMemo(() => outlineRows(outlines), [outlines]);
  const folders = useMemo(() => outlineFolders(rows), [rows]);
  const suggestions = useMemo(() => freeSubjects(outlines), [outlines]);
  const { searching, hits } = useOutlineSearch(outlines, query);
  // Una carpeta que ya no existe, por ejemplo al borrar su último apunte, enseña todos
  const folder = folders.find((entry) => entry.key === params.get('carpeta'));
  const found = rows.filter((row) => hits.has(row.outline.id));
  const shown = folder ? folder.rows : rows;

  // El apunte del día es uno normal, con la fecha de título. Si ya está, se abre ese
  const openToday = async () => {
    if (busy) return;
    const date = new Date().toLocaleDateString('es-MX', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    // El título es la fecha sola, que cabe en la hoja. Los de antes decían Apunte del y se siguen encontrando
    const title = date;
    const existing =
      outlines.find((outline) => outline.title === title) ??
      outlines.find((outline) => outline.title === text.folders.todayOldTitle(date));
    if (existing) {
      void navigate(outlineHref(existing.id, { line: resumeLine(existing.nodes) }));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const outline = await createOutline(api, session.user, {
        title,
        // Nace con una línea en blanco, así abre con el cursor en ella
        nodes: [{ id: newId(), text: '', children: [] }],
      });
      track('outline_created', { template: 'blank', class_mode: false });
      void navigate(outlineHref(outline.id, { line: resumeLine(outline.nodes) }));
    } catch {
      setProblem(text.folders.todayFailed);
      setBusy(false);
    }
  };

  const newButton = (className?: string) => (
    <Button
      type="button"
      className={className}
      onClick={() => {
        setCreating(true);
      }}
    >
      <Plus aria-hidden />
      {text.newOutline}
    </Button>
  );
  const guide = (
    <Button asChild variant="ghost" size="icon" className="shrink-0">
      <Link to={guideHref()} aria-label={text.guide} title={text.guide}>
        <CircleHelp aria-hidden />
      </Link>
    </Button>
  );
  const alert = problem ? (
    <p role="alert" className="text-sm text-danger">
      {problem}
    </p>
  ) : null;
  const drawer = creating ? (
    <NewOutlineDrawer
      session={session}
      decks={decks}
      suggestions={suggestions}
      subjectName={folder?.name ?? ''}
      onClose={() => {
        setCreating(false);
      }}
    />
  ) : null;

  if (outlines.length === 0) {
    return (
      <>
        <EmptyState
          title={t.outlines.listTitle}
          className="[&_p]:text-base"
          description={
            readOnly ? contentLaneText.toolsLock.readOnly.apuntes.empty : t.outlines.empty
          }
          action={
            <div className="flex flex-wrap gap-2 pt-1">
              {readOnly ? null : (
                <>
                  {newButton()}
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => {
                      void openToday();
                    }}
                  >
                    {text.folders.todayFirst}
                  </Button>
                </>
              )}
              <Button asChild variant={readOnly ? 'secondary' : 'link'} className="px-3">
                <Link to={guideHref()}>{text.guide}</Link>
              </Button>
            </div>
          }
        />
        {alert}
        {drawer}
      </>
    );
  }

  const toolbar = (
    <div
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-2',
        // Junto a las pestañas si cabe, con el buscador tomando lo que sobra. Si no, en su propio renglón
        barSlot === undefined ? null : 'flex-1 basis-[36rem]',
      )}
    >
      <div className="relative min-w-0 flex-1 basis-56 lg:basis-40">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-muted"
        />
        <input
          type="search"
          aria-label={t.outlines.search}
          placeholder={text.searchPlaceholder}
          value={query}
          className={cn(fieldControl, 'min-h-touch rounded-full pl-10')}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
      </div>
      {guide}
      {/* Los resultados siempre salen en renglones, así que mientras busca no hay vista que elegir */}
      {searching ? null : (
        <SegmentedControl
          label={text.views.label}
          value={view}
          options={[
            { value: 'sheets', label: text.views.sheets },
            { value: 'list', label: text.views.list },
          ]}
          onChange={(next) => {
            setView(next);
            writeSheetView(next);
          }}
        />
      )}
      {readOnly ? null : newButton('max-sm:ml-auto')}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {barSlot === undefined ? toolbar : barSlot ? createPortal(toolbar, barSlot) : null}
      {alert}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start">
        {/* En computadora las carpetas se quedan en su lugar al buscar. La búsqueda recorre todas, y tocar una la suelta */}
        <OutlineFolders
          folders={folders}
          total={rows.length}
          selected={searching ? null : (folder?.key ?? null)}
          className={cn(searching && 'max-lg:hidden')}
          onPick={() => {
            setQuery('');
          }}
          {...(readOnly
            ? {}
            : {
                onToday: () => {
                  void openToday();
                },
              })}
        />
        {searching ? (
          <section aria-label={text.resultsLabel} className="flex min-w-0 flex-col gap-2">
            <p role="status" className="text-sm text-fg-muted">
              {found.length === 0 ? t.outlines.noMatches : t.outlines.searchResults(found.length)}
            </p>
            {found.length > 0 ? (
              <ListCard>
                <OutlineRows rows={found} hits={hits} detailOf={folderNameOf} />
              </ListCard>
            ) : null}
          </section>
        ) : (
          <section aria-label={text.sheetsLabel} className="min-w-0">
            {view === 'sheets' ? (
              <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,12.5rem),1fr))] gap-3 p-0">
                {shown.map((row) => (
                  <li key={row.outline.id} className="min-w-0">
                    <OutlineSheet row={row} />
                  </li>
                ))}
              </ul>
            ) : (
              <ListCard>
                <OutlineRows rows={shown} hits={NO_HITS} detailOf={folderNameOf} />
              </ListCard>
            )}
          </section>
        )}
      </div>
      {drawer}
    </div>
  );
}

function ListCard({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-line bg-surface px-4 py-1">{children}</div>;
}
