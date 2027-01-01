// Un apunte abierto. El editor en esquema a la izquierda y, a un lado, las tarjetas que salen de él,
// las tarjetas con IA, sus enlaces y las marcas rápidas. Todo se guarda solo. El editor es una pieza
// de carga diferida porque TipTap pesa y no hace falta fuera de esta pantalla.
//
// B6 del plan del cambio. Arriba del editor van el mazo y el tema del apunte y su esquema para saltar
// a una sección. El modo clase deja solo el editor, a todo lo ancho, para escribir rápido.
//
// Solo para leer (readOnly), en pregrado sin curso activo, el apunte se lee con su esquema y sus enlaces. No se escribe,
// no se cambia el mazo ni el tema, no salen las tarjetas que darían sus líneas ni las tarjetas con IA, y no se crea ni
// se borra ningún apunte. Igual que Mazos en consulta
import { ArrowLeft, Maximize2, Minimize2, Timer, Trash2 } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { CheckboxField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { CardPreview } from './CardPreview';
import { CheatSheet } from './CheatSheet';
import { lineBadge } from './lineBadge';
import { OutlineAiCards } from './OutlineAiCards';
import { OutlineLessonLinks } from './OutlineLessonLinks';
import { OutlineLinks } from './OutlineLinks';
import { OutlineSettings } from './OutlineSettings';
import { OutlineStructure } from './OutlineStructure';
import { RecallSprint } from './RecallSprint';
import { useOutlineDocument, type OutlineViewProps } from './useOutlineDocument';

const OutlineEditor = lazy(() =>
  import('./OutlineEditor').then((module) => ({ default: module.OutlineEditor })),
);

export function OutlinePage({
  session,
  outline,
  outlines,
  decks,
  initialLine = null,
  readOnly = false,
}: OutlineViewProps) {
  const text = t.outlines;
  const {
    classMode,
    setClassMode,
    recallOpen,
    setRecallOpen,
    nodes,
    deferredNodes,
    title,
    titleError,
    onNodes,
    onTitle,
    busy,
    problem,
    status,
    statusText,
    conflict,
    plan,
    cardTotal,
    links,
    suggestions,
    deck,
    deckName,
    keepCards,
    setKeepCards,
    saveSettings,
    createMissing,
    remove,
    jumpRef,
    jump,
  } = useOutlineDocument({ session, outline, outlines, decks, readOnly });
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link to={screenPath('outlines')}>
            <ArrowLeft aria-hidden />
            {text.backToList}
          </Link>
        </Button>
        {readOnly ? null : (
          <>
            <p
              role="status"
              className={
                status === 'error' ? 'text-sm font-medium text-danger' : 'text-sm text-fg-muted'
              }
            >
              {statusText}
            </p>
            <Button
              type="button"
              variant="secondary"
              className="ml-auto"
              onClick={() => {
                setRecallOpen(true);
              }}
            >
              <Timer aria-hidden />
              {t.recallSprint.open}
            </Button>
            <Button
              type="button"
              variant="secondary"
              aria-pressed={classMode}
              title={text.editor.classModeHint}
              onClick={() => {
                setClassMode(!classMode);
              }}
            >
              {classMode ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
              {text.editor.classMode}
            </Button>
          </>
        )}
      </div>
      {recallOpen && !readOnly ? (
        <RecallSprint
          session={session}
          outline={outline}
          onClose={() => {
            setRecallOpen(false);
          }}
        />
      ) : null}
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

      <div
        className={cn(
          'grid gap-4',
          !classMode && 'lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start',
        )}
      >
        <Card className="flex min-w-0 flex-col gap-3 p-3 sm:p-4" aria-label={title}>
          <TextField
            label={text.editor.titleLabel}
            value={title}
            maxLength={120}
            readOnly={readOnly}
            error={titleError ? text.titleRequired : null}
            onChange={(event) => {
              onTitle(event.target.value);
            }}
          />
          {deck ? (
            <p className="text-sm text-fg-muted">{text.editor.deck(deck.name)}</p>
          ) : readOnly ? null : (
            <p role="alert" className="text-sm font-medium text-danger">
              {text.editor.deckMissing}
            </p>
          )}
          {outline.lesson ? <OutlineLessonLinks outline={outline} nodes={deferredNodes} /> : null}
          {readOnly ? null : (
            <OutlineSettings
              outline={outline}
              decks={decks}
              userId={session.user.id}
              suggestions={suggestions}
              busy={busy}
              onSave={saveSettings}
            />
          )}
          <OutlineStructure nodes={deferredNodes} onJump={jump} />
          <Suspense fallback={<LoadingState label={text.loading} />}>
            <OutlineEditor
              nodes={nodes}
              onChange={onNodes}
              badgeOf={lineBadge}
              autoFocus={classMode}
              initialLine={initialLine}
              jumpRef={jumpRef}
              readOnly={readOnly}
            />
          </Suspense>
        </Card>

        {classMode ? null : (
          <div className="flex min-w-0 flex-col gap-4">
            {readOnly ? null : (
              <>
                <Card>
                  <CardPreview plans={plan.plans} issues={plan.issues} />
                </Card>
                <Card>
                  <OutlineAiCards
                    session={session}
                    outline={outline}
                    nodes={deferredNodes}
                    deckName={deckName}
                    onJump={jump}
                  />
                </Card>
              </>
            )}
            <Card>
              <OutlineLinks
                targets={links.targets}
                missing={links.missing}
                backlinks={links.backlinks}
                busy={busy}
                {...(readOnly
                  ? {}
                  : {
                      onCreate: (missingTitle: string) => {
                        void createMissing(missingTitle);
                      },
                    })}
              />
            </Card>
            {readOnly ? null : (
              <Card>
                <CheatSheet />
              </Card>
            )}
          </div>
        )}
      </div>

      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}

      {readOnly ? null : (
        <div className="flex flex-col items-start gap-3 border-t border-line pt-4">
          {confirmingDelete ? (
            <div className="flex flex-col gap-3" role="group" aria-label={text.remove.title}>
              <p className="text-sm">{text.remove.body(cardTotal)}</p>
              {cardTotal > 0 ? (
                <CheckboxField
                  label={text.remove.keepCards}
                  checked={keepCards}
                  onChange={(event) => {
                    setKeepCards(event.target.checked);
                  }}
                />
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="danger"
                  disabled={busy}
                  onClick={() => {
                    void remove();
                  }}
                >
                  {text.remove.confirm}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setConfirmingDelete(false);
                  }}
                >
                  {text.remove.cancel}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setConfirmingDelete(true);
              }}
            >
              <Trash2 aria-hidden />
              {text.remove.button}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
