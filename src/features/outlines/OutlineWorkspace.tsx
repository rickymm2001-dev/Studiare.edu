// Un apunte abierto en pregrado (maqueta de interiores, 31 de diciembre de 2026). Arriba, dónde está, si ya se guardó y qué
// hacer con él. Al centro el título grande y el editor, y a un lado su columna (OutlineAside). El mazo, el tema y borrar
// van en el menú de tres puntos, porque se usan poco. Guarda igual que la página del ENARM (useOutlineDocument).
//
// Solo para leer, sin curso activo, el apunte se lee con su esquema, sus minutos y sus enlaces
import {
  ChevronRight,
  Ellipsis,
  FolderInput,
  Layers,
  Maximize2,
  Minimize2,
  Timer,
  Trash2,
} from 'lucide-react';
import { lazy, Suspense, useId, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { screenPath } from '@/app/screens';
import { t } from '@/i18n/es-MX';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import { outlinesViewText } from '@/i18n/lanes/outlinesView';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { ConfirmDialog } from '@/ui/components/dialog';
import { CheckboxField } from '@/ui/components/field';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';
import { reviewPresetState } from '../review/reviewPreset';
import { lineBadge } from './lineBadge';
import { OutlineAside } from './OutlineAside';
import { LessonLink, LineMoment } from './OutlineLessonLinks';
import { folderHref } from './outlineNav';
import { OutlineSettingsForm } from './OutlineSettings';
import { RecallSprint } from './RecallSprint';
import { folderKeyOf, folderNameOf, lineTexts } from './sheetModel';
import { useOutlineDocument, type OutlineViewProps } from './useOutlineDocument';

const OutlineEditor = lazy(() =>
  import('./OutlineEditor').then((module) => ({ default: module.OutlineEditor })),
);

const view = outlinesViewText.page;

export function OutlineWorkspace(props: OutlineViewProps) {
  const { session, outline, decks, initialLine = null, readOnly = false } = props;
  const text = t.outlines;
  const navigate = useNavigate();
  const doc = useOutlineDocument(props);
  const { classMode, conflict, deck, jumpRef } = doc;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const titleId = useId();
  const folder = folderNameOf(outline) || lessonStudyLaneText.outlines.looseTitle;

  // El minuto va junto a su línea, como en la clase. Sin minutos el editor no aparta lugar para ellos
  const lineAside = useMemo(() => {
    const { lesson, moments = {} } = outline;
    if (!lesson || Object.keys(moments).length === 0) return undefined;
    const lines = lineTexts(doc.deferredNodes);
    return (nodeId: string) => {
      const moment = moments[nodeId];
      return moment ? (
        <LineMoment lessonId={lesson.lessonId} moment={moment} line={lines.get(nodeId) ?? ''} />
      ) : null;
    };
  }, [outline, doc.deferredNodes]);

  const practice = async () => {
    if (!deck) return;
    // Lo último que escribió ya es tarjeta cuando abre el repaso. Si no se pudo guardar se queda aquí, con su aviso
    const flushed = await doc.flush();
    if (!flushed.saved) return;
    void navigate(screenPath('review'), {
      state: reviewPresetState({ mode: 'today', unitId: deck.id }),
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <nav aria-label={view.trail} className="flex min-w-0 items-center gap-1 text-base">
          <Link
            to={screenPath('outlines')}
            className="inline-flex min-h-touch items-center font-semibold text-primary-ink hover:underline"
          >
            {view.root}
          </Link>
          <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
          <Link
            to={folderHref(folderKeyOf(outline))}
            className="inline-flex min-h-touch min-w-0 items-center font-semibold text-primary-ink hover:underline"
          >
            <span className="truncate">{folder}</span>
          </Link>
        </nav>
        {readOnly ? null : (
          <>
            <p
              role="status"
              className={
                doc.status === 'error'
                  ? 'min-w-0 text-sm font-medium text-danger'
                  : 'text-sm text-fg-muted'
              }
            >
              {doc.statusText}
            </p>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {classMode ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    doc.setClassMode(false);
                  }}
                >
                  <Minimize2 aria-hidden />
                  {view.leaveClassMode}
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      doc.setRecallOpen(true);
                    }}
                  >
                    <Timer aria-hidden />
                    {t.recallSprint.open}
                  </Button>
                  {deck && doc.cardTotal > 0 ? (
                    <Button
                      type="button"
                      title={view.practiceHint(deck.name)}
                      onClick={() => {
                        void practice();
                      }}
                    >
                      <Layers aria-hidden />
                      {view.practice}
                    </Button>
                  ) : null}
                </>
              )}
              <Menu
                trigger={
                  <Button type="button" variant="ghost" size="icon" aria-label={view.more}>
                    <Ellipsis aria-hidden />
                  </Button>
                }
              >
                {classMode ? null : (
                  <MenuItem
                    onSelect={() => {
                      doc.setClassMode(true);
                    }}
                  >
                    <Maximize2 aria-hidden />
                    {text.editor.classMode}
                  </MenuItem>
                )}
                <MenuItem
                  onSelect={() => {
                    setSettingsOpen(true);
                  }}
                >
                  <FolderInput aria-hidden />
                  {text.settings.title}
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  danger
                  onSelect={() => {
                    setConfirmingDelete(true);
                  }}
                >
                  <Trash2 aria-hidden />
                  {text.remove.button}
                </MenuItem>
              </Menu>
            </div>
          </>
        )}
      </div>

      {conflict ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm text-danger">
          <p>{text.editor.conflict}</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              window.location.reload();
            }}
          >
            {text.editor.reload}
          </Button>
        </div>
      ) : null}
      {!deck && !readOnly ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p className="font-medium">{text.editor.deckMissing}</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setSettingsOpen(true);
            }}
          >
            {view.chooseDeck}
          </Button>
        </div>
      ) : null}
      {doc.problem && !confirmingDelete ? (
        <p role="alert" className="text-sm text-danger">
          {doc.problem}
        </p>
      ) : null}

      <div
        className={cn(
          'grid gap-4',
          !classMode && 'lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start',
        )}
      >
        <Card className="flex min-w-0 flex-col gap-3 p-4 sm:p-5" aria-label={doc.title}>
          <div className="flex flex-col gap-1">
            <label htmlFor={titleId} className="sr-only">
              {text.editor.titleLabel}
            </label>
            <input
              id={titleId}
              value={doc.title}
              maxLength={120}
              readOnly={readOnly}
              aria-invalid={doc.titleError ? true : undefined}
              aria-describedby={doc.titleError ? `${titleId}-error` : undefined}
              className="min-h-touch w-full min-w-0 rounded-sm bg-transparent px-1 text-title-lg font-extrabold tracking-tight text-heading text-ellipsis"
              onChange={(event) => {
                doc.onTitle(event.target.value);
              }}
            />
            {doc.titleError ? (
              <p id={`${titleId}-error`} role="alert" className="px-1 text-sm text-danger">
                {text.titleRequired}
              </p>
            ) : null}
            {deck ? (
              <p className="px-1 text-sm text-fg-muted">{text.editor.deck(deck.name)}</p>
            ) : null}
          </div>
          {outline.lesson ? <LessonLink lesson={outline.lesson} /> : null}
          {/* La tarjeta ya es la hoja, así que aquí el editor va sin su propio recuadro (outline.css) */}
          <div className="outline-plain">
            <Suspense fallback={<LoadingState label={text.loading} />}>
              <OutlineEditor
                nodes={doc.nodes}
                onChange={doc.onNodes}
                badgeOf={lineBadge}
                autoFocus={classMode}
                initialLine={initialLine}
                jumpRef={jumpRef}
                readOnly={readOnly}
                {...(lineAside ? { lineAside } : {})}
              />
            </Suspense>
          </div>
        </Card>
        {classMode ? null : (
          <OutlineAside
            session={session}
            outline={outline}
            nodes={doc.deferredNodes}
            plan={doc.plan}
            links={doc.links}
            deckName={doc.deckName}
            busy={doc.busy}
            readOnly={readOnly}
            onJump={doc.jump}
            onCreateLink={(title) => {
              void doc.createMissing(title);
            }}
          />
        )}
      </div>

      {doc.recallOpen && !readOnly ? (
        <RecallSprint
          session={session}
          outline={outline}
          onClose={() => {
            doc.setRecallOpen(false);
          }}
        />
      ) : null}
      <SideDrawer
        open={settingsOpen && !readOnly}
        onClose={() => {
          setSettingsOpen(false);
        }}
        title={text.settings.title}
        icon={FolderInput}
        closeLabel={view.closeSettings}
      >
        <div className="flex flex-col gap-4">
          <OutlineSettingsForm
            outline={outline}
            decks={decks}
            userId={session.user.id}
            suggestions={doc.suggestions}
            busy={doc.busy}
            onSave={doc.saveSettings}
          />
        </div>
      </SideDrawer>
      <ConfirmDialog
        open={confirmingDelete && !readOnly}
        title={text.remove.title}
        body={text.remove.body(doc.cardTotal)}
        confirmLabel={text.remove.confirm}
        cancelLabel={text.remove.cancel}
        danger
        busy={doc.busy}
        onConfirm={() => {
          void doc.remove();
        }}
        onCancel={() => {
          setConfirmingDelete(false);
        }}
      >
        {doc.cardTotal > 0 ? (
          <CheckboxField
            label={text.remove.keepCards}
            checked={doc.keepCards}
            onChange={(event) => {
              doc.setKeepCards(event.target.checked);
            }}
          />
        ) : null}
        {doc.problem ? (
          <p role="alert" className="text-sm text-danger">
            {doc.problem}
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
