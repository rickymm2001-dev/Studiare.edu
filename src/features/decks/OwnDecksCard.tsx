// Tus mazos (pantalla 12). Los mazos del alumno, como Mis errores que arma la app con sus preguntas
// falladas y los que crea a mano, que se pueden llenar de tarjetas y borrar. Cada mazo de primer
// nivel dice sus temas, que salen de sus submazos o etiquetas (B4 del plan del cambio).
// En pregrado cada mazo es un renglón con su cuenta, Repasar y un menú (OwnDeckRow), y crear va plegado tras su botón.
import { Layers, PencilLine, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { screenPath } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { isEditableDeck, type Deck } from '@/data/schemas/decks';
import type { FsrsCardState } from '@/data/schemas/common';
import type { TopicOutline } from '@/engines/deckTopics';
import { createManualDeck, deleteManualDeck, DECK_NAME_MAX } from '@/data/usecases/manualDecks';
import {
  MAX_DECK_DEPTH,
  deckDepth,
  descendantIds,
  deckPath,
  deckIndent,
  flattenDeckTree,
} from '@/engines/deckTree';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card, CardHeader, CardTitle } from '@/ui/components/card';
import { SelectField, TextField } from '@/ui/components/field';
import type { ReadySession } from '../shared/RequireSession';
import { DeckEditorDialog } from './DeckEditorDialog';
import { DeckOrganizer } from './DeckOrganizer';
import { DeleteDeckConfirm } from './DeleteDeckConfirm';
import { DeckTopics } from './DeckTopics';
import { OwnDeckRow, type OwnDeckFigures } from './OwnDeckRow';
import { cardEditorPath } from './deckActionPaths';

export function OwnDecksCard({
  session,
  decks,
  cardsByDeck,
  topics,
  states,
  figures,
  readOnly = false,
}: {
  session: ReadySession;
  /** Los mazos del alumno, de Mis errores y a mano */
  decks: readonly Deck[];
  cardsByDeck: ReadonlyMap<string, readonly string[]>;
  /** Los temas de cada mazo de primer nivel, por su ID */
  topics: ReadonlyMap<string, TopicOutline>;
  states: ReadonlyMap<string, FsrsCardState>;
  /** Con ellas cada mazo va en un renglón compacto, como en pregrado. Sin ellas va la ficha del ENARM */
  figures?: OwnDeckFigures | undefined;
  /** En consulta. Se ven los mazos con sus cifras, sin crear, editar, organizar ni borrar (pregrado sin curso activo) */
  readOnly?: boolean;
}) {
  const api = useDataApi();
  const navigate = useNavigate();
  const ownScreen = isPregradoBuild();
  const [editing, setEditing] = useState<Deck | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [organizingId, setOrganizingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [creating, setCreating] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Los apuntes que viven en un mazo no se borran con él, pero sus tarjetas sí. Se avisa antes
  const outlines = useLiveData(() => api.repos.outlines.list(), [api.repos]);
  // Todos los mazos, para nombrar el padre de uno propio que cuelga de un precargado, como la capa
  // del alumno donde quedan sus tarjetas en ese mazo (B5, 4.16 del plan del cambio)
  const allDecks = useLiveData(() => api.repos.decks.list(), [api.repos]);
  const outlinesIn = (deckId: string) => {
    const doomed = descendantIds(decks, deckId);
    return (outlines ?? []).filter(
      (outline) => outline.ownerId === session.user.id && doomed.has(outline.deckId),
    ).length;
  };

  const create = async () => {
    if (name.trim() === '') {
      setNameError(t.decks.nameError);
      return;
    }
    setNameError(null);
    setProblem(null);
    setBusy(true);
    try {
      const deck = await createManualDeck(api, session.user, {
        name,
        parentId: validParent === '' ? null : validParent,
      });
      setName('');
      // Al crearlo se abre el editor, para escribir la primera tarjeta de una vez
      if (ownScreen) await navigate(cardEditorPath(deck.id));
      else setEditing(deck);
    } catch {
      setProblem(t.decks.createError);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (deck: Deck) => {
    setProblem(null);
    try {
      await deleteManualDeck(api, session.user, deck.id);
      setConfirmingId(null);
    } catch {
      setProblem(t.decks.deleteError);
    }
  };

  // En orden de árbol, cada mazo después del que lo contiene. El destino solo ofrece mazos a mano
  const ordered = flattenDeckTree(decks);
  // Un mazo del último nivel ya no admite submazos
  const manualTargets = flattenDeckTree(
    decks.filter((deck) => isEditableDeck(deck, session.user.id)),
  ).filter(({ deck }) => deckDepth(decks, deck.id) < MAX_DECK_DEPTH - 1);
  // Si el mazo elegido ya no existe, se crea en el primer nivel
  const validParent = manualTargets.some(({ deck }) => deck.id === parentId) ? parentId : '';

  const compact = figures !== undefined;
  // Sin mazos todavía el formulario va a la vista, porque es lo único que se puede hacer aquí
  const showForm = !readOnly && (!compact || creating || ordered.length === 0);

  const createForm = (
    <form
      className="flex min-w-0 flex-1 flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <div className="flex flex-col">
        <span className="font-semibold">{t.decks.createTitle}</span>
        <span className="text-sm text-fg-muted">{t.decks.createBody}</span>
      </div>
      <TextField
        label={t.decks.nameLabel}
        // Solo cuando el alumno acaba de pedir el formulario
        autoFocus={creating}
        value={name}
        maxLength={DECK_NAME_MAX}
        error={nameError}
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
      {manualTargets.length > 0 ? (
        <SelectField
          label={t.decks.parentLabel}
          value={validParent}
          options={[
            { value: '', label: t.decks.topLevel },
            ...manualTargets.map(({ deck, depth }) => ({
              value: deck.id,
              label: `${deckIndent(depth)}${deck.name}`,
            })),
          ]}
          onChange={(event) => {
            setParentId(event.target.value);
          }}
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? t.decks.creating : t.decks.createButton}
        </Button>
        {compact && ordered.length > 0 ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setCreating(false);
            }}
          >
            {t.decks.confirmDeleteNo}
          </Button>
        ) : null}
      </div>
    </form>
  );

  return (
    <Card aria-labelledby="tus-mazos-titulo">
      {compact ? (
        <div className="mb-1 flex min-h-touch items-center justify-between gap-3">
          <CardTitle id="tus-mazos-titulo">{t.decks.yoursTitle}</CardTitle>
          {readOnly || showForm ? null : (
            <Button
              variant="ghost"
              size="sm"
              className="-mr-2 text-primary-ink pointer-coarse:min-h-touch"
              onClick={() => {
                setCreating(true);
              }}
            >
              <Plus aria-hidden />
              {t.decks.createTitle}
            </Button>
          )}
        </div>
      ) : (
        <CardHeader>
          <CardTitle id="tus-mazos-titulo">{t.decks.yoursTitle}</CardTitle>
        </CardHeader>
      )}
      <ul
        className={cn(compact ? 'flex flex-col divide-y divide-line' : 'grid gap-3 md:grid-cols-2')}
      >
        {/* El formulario va antes de la lista en pregrado, junto al botón que lo abre */}
        {compact && showForm ? <li className="pb-4">{createForm}</li> : null}
        {ordered.map(({ deck, depth }) => {
          if (figures) {
            return (
              <OwnDeckRow
                key={deck.id}
                session={session}
                deck={deck}
                depth={depth}
                decks={decks}
                outlines={outlinesIn(deck.id)}
                topics={topics.get(deck.id)}
                cardsByDeck={cardsByDeck}
                states={states}
                figures={figures}
                readOnly={readOnly}
                onRemove={() => remove(deck)}
              />
            );
          }
          const cardIds = cardsByDeck.get(deck.id) ?? [];
          const studied = cardIds.filter((cardId) => states.has(cardId)).length;
          const manual = isEditableDeck(deck, session.user.id);
          return (
            <li key={deck.id} className="flex items-start gap-3">
              <Layers aria-hidden className="mt-0.5 size-5 shrink-0 text-fg-muted" />
              <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="flex flex-wrap items-center gap-2 font-semibold">{deck.name}</span>
                {deck.parentId ? (
                  <span className="text-xs text-fg-muted">
                    {t.decks.inside(deckPath(allDecks ?? decks, deck.parentId).join(' › '))}
                  </span>
                ) : null}
                <span className="text-sm text-fg-muted">
                  {manual && cardIds.length === 0
                    ? t.decks.editor.empty
                    : t.decks.progress(studied, cardIds.length)}
                </span>
                <DeckTopics deckName={deck.name} outline={topics.get(deck.id)} className="w-full" />
                {confirmingId === deck.id ? (
                  <DeleteDeckConfirm
                    name={deck.name}
                    outlines={outlinesIn(deck.id)}
                    onConfirm={() => {
                      void remove(deck);
                    }}
                    onCancel={() => {
                      setConfirmingId(null);
                    }}
                  />
                ) : (
                  <div className="flex flex-wrap gap-1">
                    <Button asChild size="sm" variant="ghost">
                      <Link to={screenPath('review')}>{t.widgets.today.review}</Link>
                    </Button>
                    {manual && !readOnly ? (
                      <>
                        {ownScreen ? (
                          <Button asChild size="sm" variant="ghost">
                            <Link
                              to={cardEditorPath(deck.id)}
                              aria-label={`${t.decks.editCards}. ${deck.name}`}
                            >
                              {t.decks.editCards}
                            </Link>
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`${t.decks.editCards}. ${deck.name}`}
                            onClick={() => {
                              setEditing(deck);
                            }}
                          >
                            {t.decks.editCards}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t.decks.organizeLabel(deck.name)}
                          aria-expanded={organizingId === deck.id}
                          onClick={() => {
                            setOrganizingId(organizingId === deck.id ? null : deck.id);
                          }}
                        >
                          {t.decks.organize}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`${t.decks.deleteDeck}. ${deck.name}`}
                          onClick={() => {
                            setConfirmingId(deck.id);
                          }}
                        >
                          {t.decks.deleteDeck}
                        </Button>
                      </>
                    ) : null}
                  </div>
                )}
                {organizingId === deck.id ? (
                  <DeckOrganizer key={deck.id} session={session} deck={deck} decks={decks} />
                ) : null}
              </div>
            </li>
          );
        })}
        {compact || readOnly ? null : (
          <li className="flex items-start gap-3">
            <PencilLine aria-hidden className="mt-0.5 size-5 shrink-0 text-fg-muted" />
            {createForm}
          </li>
        )}
        {readOnly && ordered.length === 0 ? (
          <li className="text-sm text-fg-muted">{t.decks.noneYet}</li>
        ) : null}
      </ul>
      {problem ? (
        <p role="alert" className="mt-2 text-sm font-medium text-danger">
          {problem}
        </p>
      ) : null}
      {editing ? (
        <DeckEditorDialog
          session={session}
          deck={editing}
          onClose={() => {
            setEditing(null);
          }}
        />
      ) : null}
    </Card>
  );
}
