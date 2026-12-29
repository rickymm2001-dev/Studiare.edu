// Tarjetas de la clase. Una tarjeta rápida, básica o de hueco, que se guarda en el mazo de la clase con el minuto
// actual si el reproductor lo informa, la lista de las tarjetas de esta clase con su minuto, Repasar este mazo y
// Editar todo, que abre el editor de mazo de siempre. Todo sale de los casos de uso de lessonStudy, y las mismas
// acciones (lessonStudyActions) servirán a la transcripción después
import { lazy, memo, Suspense, useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type { ReadySession } from '../shared/RequireSession';
import { screenPath } from '@/app/screens';
import { htmlToText } from '@/data/content/plainText';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { isLive, type Note } from '@/data/schemas/decks';
import { errorOwnerKey } from '@/data/usecases/errorCards';
import { lessonStudyIds, type LessonContext } from '@/data/usecases/lessonStudy';
import type { LessonMoment } from '@/engines/lessonMoments';
import { validateDraft, type DraftError, type NoteDraft } from '@/data/usecases/manualDecks';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { emptyDraft } from '../decks/noteDraft';
import { NoteDraftFields } from '../decks/NoteDraftFields';
import { reviewPresetState } from '../review/reviewPreset';
import { useLessonClock } from '../video/useLessonClock';
import type { CardDraftMemory } from './cardDraftMemory';
import { useLessonStudyActions } from './lessonStudyActions';
import { MomentButton } from './MomentButton';
import { momentClock } from './momentLabel';

const DeckEditorDialog = lazy(() =>
  import('../decks/DeckEditorDialog').then((module) => ({ default: module.DeckEditorDialog })),
);

const text = lessonLaneText.cards;
/** La tarjeta rápida ofrece las dos que se escriben de corrido. La inversa se hace con Editar todo */
const QUICK_KINDS = ['basic', 'cloze'] as const;

/** Primeras palabras de una tarjeta, para nombrar su botón de minuto */
function previewOf(note: Note): string {
  const raw = htmlToText(note.kind === 'cloze' ? note.text : note.front).replace(/\s+/g, ' ');
  return raw.length > 60 ? `${raw.slice(0, 57)}…` : raw;
}

export const LessonCardsPanel = memo(function LessonCardsPanel({
  session,
  context,
  memory,
}: {
  session: ReadySession;
  /** Debe ser estable entre pinturas */
  context: LessonContext;
  /** Donde se queda la tarjeta a medias al cambiar de pestaña. Debe ser estable entre pinturas */
  memory?: CardDraftMemory;
}) {
  const { repos } = useDataApi();
  const navigate = useNavigate();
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
    if (!deck) return { deck: null, notes: [] as Note[] };
    const notes = (await repos.notes.listAllByDeck(deck.id)).filter(isLive);
    return { deck, notes };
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
  const notes = [...(lessonDeck?.notes ?? [])].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const deck = lessonDeck?.deck ?? null;

  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-3"
        aria-labelledby="clase-tarjeta-rapida"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div>
          <h2 id="clase-tarjeta-rapida" className="text-lg font-bold text-heading">
            {text.quickTitle}
          </h2>
          <p className="text-sm text-fg-muted">{text.quickHint}</p>
        </div>
        <NoteDraftFields
          draft={draft}
          onChange={changeDraft}
          kinds={QUICK_KINDS}
          onKindChange={() => {
            setError(null);
          }}
        />
        <div className="flex flex-col">
          <label className="flex min-h-11 items-center gap-3">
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
            <span className="font-semibold text-fg">{text.withMoment}</span>
          </label>
          {available ? null : (
            <p id="clase-tarjeta-minuto-ayuda" className="text-sm text-fg-muted">
              {text.withMomentUnavailable}
            </p>
          )}
        </div>
        {errorText ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {errorText}
          </p>
        ) : null}
        <p role="status" className="min-h-5 text-sm font-medium text-success">
          {savedAt && error === null ? savedAt : ''}
        </p>
        <Button type="submit" disabled={saving} className="self-start">
          {saving ? text.saving : text.save}
        </Button>
      </form>

      <section aria-labelledby="clase-tarjetas-lista" className="flex flex-col gap-3">
        <h3 id="clase-tarjetas-lista" className="font-semibold text-fg">
          {text.listTitle(notes.length)}
        </h3>
        {lessonDeck === undefined ? <LoadingState label={text.loading} /> : null}
        {lessonDeck !== undefined && notes.length === 0 ? (
          <p className="text-sm text-fg-muted">{text.empty}</p>
        ) : null}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {notes.map((note) => {
            const preview = previewOf(note);
            const at = note.lessonAt;
            return (
              <li
                key={note.id}
                className="flex items-start justify-between gap-3 rounded-md border border-line p-2"
              >
                <span className="min-w-0 flex-1 text-sm break-words">{preview}</span>
                {at ? (
                  <MomentButton
                    moment={{ part: at.part, seconds: at.seconds }}
                    canSeek={available}
                    onSeek={seek}
                    spokenSuffix={preview}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
        {deck && notes.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                void navigate(screenPath('review'), {
                  state: reviewPresetState({ mode: 'today', unitId: deck.id }),
                });
              }}
            >
              {text.review}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setEditing(true);
              }}
            >
              {text.editAll}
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
