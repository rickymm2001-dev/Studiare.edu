// Tarjetas de la clase. Una tarjeta rápida, básica o de hueco, que se guarda en el mazo de la clase con el minuto
// actual si el reproductor lo informa, la lista de las tarjetas de esta clase con su pregunta, su respuesta y su minuto,
// Editar todo, que abre el editor de mazo de siempre, y al pie Repasar las de esta clase, que las practica en este mismo
// panel con el video al lado (LessonPractice). Una tarjeta que salió de una línea de los apuntes no guarda minuto propio,
// así que lleva el de su línea. Todo sale de los casos de uso de lessonStudy, y las mismas
// acciones (lessonStudyActions) servirán a la transcripción después
import { Layers } from 'lucide-react';
import { lazy, memo, Suspense, useCallback, useMemo, useState } from 'react';
import type { ReadySession } from '../shared/RequireSession';
import { htmlToText } from '@/data/content/plainText';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import type { Note } from '@/data/schemas/decks';
import { errorOwnerKey } from '@/data/usecases/errorCards';
import { lessonStudyIds, type LessonContext } from '@/data/usecases/lessonStudy';
import { maskCloze } from '@/engines/cloze';
import type { LessonMoment } from '@/engines/lessonMoments';
import { validateDraft, type DraftError, type NoteDraft } from '@/data/usecases/manualDecks';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { emptyDraft } from '../decks/noteDraft';
import { NoteDraftFields } from '../decks/NoteDraftFields';
import { useLessonClock } from '../video/useLessonClock';
import type { CardDraftMemory } from './cardDraftMemory';
import { cardMoment } from './cardMoment';
import { loadLessonCards, type NoteCards } from './lessonCards';
import { useLessonStudyActions } from './lessonStudyActions';
import { MomentButton } from './MomentButton';
import { momentClock } from './momentLabel';

const DeckEditorDialog = lazy(() =>
  import('../decks/DeckEditorDialog').then((module) => ({ default: module.DeckEditorDialog })),
);

const text = lessonLaneText.cards;
/** La tarjeta rápida ofrece las dos que se escriben de corrido. La inversa se hace con Editar todo */
const QUICK_KINDS = ['basic', 'cloze'] as const;

const oneLine = (html: string) => htmlToText(html).replace(/\s+/g, ' ').trim();

/**
 * El formulario va compacto para que las tarjetas de la clase queden a la vista. Los campos son los del editor de mazos
 * (NoteDraftFields) y se acomodan desde aquí. El título y los dos tipos comparten renglón, y donde no caben (el panel en
 * su ancho mínimo y el teléfono) el título queda solo para el lector de pantalla, igual que la leyenda y la ayuda del
 * tipo. Cada campo empieza en un renglón y crece con lo que escribes. El de hueco conserva a la vista cómo marcar el
 * hueco. relative sostiene lo que no se ve
 */
const QUICK_FORM = cn(
  'relative flex flex-wrap items-center justify-between gap-x-3 gap-y-2',
  '[&>*]:w-full [&>h2]:w-auto [&>fieldset]:w-auto',
  '[&_legend]:sr-only [&>fieldset+p]:sr-only',
  '[&_label]:text-sm [&>div_textarea]:max-h-40 [&>div_textarea]:min-h-12 [&_textarea]:[field-sizing:content]',
);

/**
 * Lo que se lee de una tarjeta en la lista. Una de hueco enseña su texto con el hueco cerrado y, abajo, lo que escribió
 * en Extra
 */
function facesOf(note: Note): { front: string; back: string } {
  return note.kind === 'cloze'
    ? { front: maskCloze(oneLine(note.text)), back: oneLine(note.extra) }
    : { front: oneLine(note.front), back: oneLine(note.back) };
}

/** Cuántas tarjetas da un renglón. Una sola, lo de siempre, no se dice */
function CardsGiven({ ready, suspended }: NoteCards) {
  const given = text.given(ready, suspended);
  if (given === '') return null;
  return (
    <p className="flex items-center gap-1 text-xs text-fg-muted">
      <Layers aria-hidden className="size-3.5 shrink-0" />
      {given}
    </p>
  );
}

/** Primeras palabras de una tarjeta, para nombrar su botón de minuto */
const previewOf = (front: string) => (front.length > 60 ? `${front.slice(0, 57)}…` : front);

export const LessonCardsPanel = memo(function LessonCardsPanel({
  session,
  context,
  memory,
  onPractice,
}: {
  session: ReadySession;
  /** Debe ser estable entre pinturas */
  context: LessonContext;
  /** Donde se queda la tarjeta a medias al cambiar de pestaña. Debe ser estable entre pinturas */
  memory?: CardDraftMemory;
  /** Abre las tarjetas de la clase para practicarlas en el panel. Debe ser estable entre pinturas */
  onPractice: () => void;
}) {
  const { repos } = useDataApi();
  const clock = useLessonClock();
  const { available } = clock;
  const seek = useCallback(
    (target: LessonMoment) => {
      clock.seek(target);
    },
    [clock],
  );
  const userId = session.user.id;
  const actions = useLessonStudyActions(repos, session.user, context);
  const api = useMemo(() => ({ repos }), [repos]);

  const lessonDeck = useLiveData(async () => {
    const ids = lessonStudyIds(await errorOwnerKey(api, userId), context);
    const deck = await repos.decks.get(ids.lessonDeckId);
    if (!deck) return null;
    const [{ notes, ready, suspended, byNote }, outline] = await Promise.all([
      loadLessonCards(repos, userId, deck.id),
      repos.outlines.get(ids.outlineId),
    ]);
    const cards = notes
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((note) => ({
        id: note.id,
        ...facesOf(note),
        at: cardMoment(note, ids.outlineId, outline?.moments ?? {}),
        gives: byNote.get(note.id),
      }));
    return { deck, cards, ready, suspended };
  }, [api, repos, userId, context]);

  const [draft, setDraft] = useState<NoteDraft>(() => memory?.read() ?? emptyDraft('basic'));
  const changeDraft = (next: NoteDraft) => {
    memory?.write(next);
    setDraft(next);
  };
  const [withMoment, setWithMoment] = useState(true);
  const [error, setError] = useState<DraftError | 'save' | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  const submit = async () => {
    if (saving) return;
    setSavedAt(null);
    const problem = validateDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      const at = withMoment && available ? clock.now() : null;
      const result = await actions.addCard(draft, at);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setSavedAt(at ? text.savedAt(momentClock(at)) : text.saved);
      // Se queda en el mismo tipo para escribir la siguiente tarjeta seguida
      changeDraft(emptyDraft(draft.kind));
    } catch {
      setError('save');
    } finally {
      setSaving(false);
    }
  };

  const errorText =
    error === null ? null : error === 'save' ? text.saveFailed : t.decks.editor.errors[error];
  const cards = lessonDeck?.cards ?? [];
  const deck = lessonDeck?.deck ?? null;
  // Las que de verdad salen al practicar, las mismas que dice el botón Practicar de Apuntes
  const ready = lessonDeck?.ready ?? 0;

  return (
    <div className="@container flex flex-1 flex-col gap-2">
      <form
        className={QUICK_FORM}
        aria-labelledby="clase-tarjeta-rapida"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2
          id="clase-tarjeta-rapida"
          className="text-base font-bold text-heading @max-[24rem]:sr-only"
        >
          {text.quickTitle}
        </h2>
        <NoteDraftFields
          draft={draft}
          onChange={changeDraft}
          kinds={QUICK_KINDS}
          onKindChange={() => {
            setError(null);
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <label className="flex min-h-11 items-center gap-2.5">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-[var(--color-indicator)]"
              checked={withMoment && available}
              disabled={!available}
              aria-describedby={available ? undefined : 'clase-tarjeta-minuto-ayuda'}
              onChange={(event) => {
                setWithMoment(event.target.checked);
              }}
            />
            <span className="text-sm text-fg">{text.withMoment}</span>
          </label>
          <Button type="submit" size="sm" disabled={saving} className="min-h-touch">
            {saving ? text.saving : text.save}
          </Button>
          {available ? null : (
            <p id="clase-tarjeta-minuto-ayuda" className="w-full text-sm text-fg-muted">
              {text.withMomentUnavailable}
            </p>
          )}
        </div>
        {errorText ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {errorText}
          </p>
        ) : null}
        {/* Su renglón está siempre apartado, así la lista no brinca al guardar */}
        <p role="status" className="min-h-5 text-sm font-medium text-success">
          {savedAt && error === null ? savedAt : ''}
        </p>
      </form>

      <section
        aria-labelledby="clase-tarjetas-lista"
        className="flex flex-1 flex-col border-t border-line pt-3"
      >
        <div className="flex min-h-touch flex-wrap items-center justify-between gap-x-3">
          <h3 id="clase-tarjetas-lista" className="text-sm font-semibold text-fg">
            {text.listTitle(ready, lessonDeck?.suspended ?? 0)}
          </h3>
          {deck && cards.length > 0 ? (
            <Button
              variant="link"
              size="sm"
              className="min-h-touch px-1"
              onClick={() => {
                setEditing(true);
              }}
            >
              {text.editAll}
            </Button>
          ) : null}
        </div>
        {lessonDeck === undefined ? <LoadingState label={text.loading} /> : null}
        {lessonDeck !== undefined && cards.length === 0 ? (
          <p className="text-sm text-fg-muted">{text.empty}</p>
        ) : null}
        {cards.length > 0 ? (
          <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
            {cards.map((card) => (
              <li key={card.id} className="flex items-start justify-between gap-3 py-3 first:pt-1">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                  <p className="line-clamp-3 font-semibold wrap-anywhere text-fg">{card.front}</p>
                  {card.back ? (
                    <p className="line-clamp-3 wrap-anywhere text-fg-muted">{card.back}</p>
                  ) : null}
                  {/* Un renglón puede dar varias tarjetas. Dicho aquí, la cuenta de arriba cuadra con la lista */}
                  {card.gives ? <CardsGiven {...card.gives} /> : null}
                </div>
                {card.at ? (
                  <MomentButton
                    moment={card.at}
                    canSeek={available}
                    onSeek={seek}
                    spokenSuffix={previewOf(card.front)}
                    withIcon
                    className="shrink-0"
                  />
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {ready > 0 ? (
          // En computadora queda al pie del panel aunque la lista sea larga. En el teléfono va al final de la lista
          // Baja sobre el relleno del panel (pb-3 en LessonWorkspace), para que la lista no asome por debajo
          <div className="mt-auto pt-3 lesson-wide:sticky lesson-wide:-bottom-3 lesson-wide:-mb-3 lesson-wide:border-t lesson-wide:border-line lesson-wide:bg-surface lesson-wide:pb-3">
            <Button variant="tint" className="w-full" onClick={onPractice}>
              <Layers aria-hidden />
              {text.review}
            </Button>
          </div>
        ) : null}
      </section>
      {editing && deck ? (
        <Suspense fallback={null}>
          <DeckEditorDialog
            session={session}
            deck={deck}
            onClose={() => {
              setEditing(false);
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
});
