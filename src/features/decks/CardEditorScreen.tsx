// Tarjeta nueva y editar tarjeta, en su propia pantalla dentro del marco de enfoque. El mazo va en ?mazo= y la tarjeta que se
// edita en ?nota=. Un solo cuadro con la pregunta y la respuesta, y al lado las tarjetas que ya tiene el mazo. Tab pasa a
// la respuesta y Ctrl con Enter guarda y deja lista la siguiente. La vista previa enseña la tarjeta como saldrá al repasar
import { ChevronDown, Eye, FileText, Layers, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import { htmlToText } from '@/data/content/plainText';
import { useDataApi } from '@/data/context';
import type { Deck, Note } from '@/data/schemas/decks';
import {
  cardOrdinals,
  clozeOrdinals,
  convertDraft,
  deleteManualNote,
  FIELD_MAX,
  isFromOutline,
  manualNoteOf,
  type NoteDraft,
} from '@/data/usecases/manualDecks';
import { deckIndent } from '@/engines/deckTree';
import { t } from '@/i18n/es-MX';
import { fileCardsPaths } from '@/i18n/lanes/fileCardsPaths';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { Kbd } from '@/ui/components/key-hint';
import { Menu, MenuCheckItem } from '@/ui/components/menu';
import { segmentedItem, segmentedList } from '@/ui/components/segmented-classes';
import { showToast } from '@/ui/components/toastStore';
import { scrollToElement } from '@/ui/scroll';
import { LoadingState } from '@/ui/states/states';
import { cardFaces } from '../review/study';
import { CardHtml } from '../shared/CardHtml';
import { RequireSession, type ReadySession } from '../shared/RequireSession';
import { ToolsModeNotice } from '../shared/ToolsGate';
import { UnsavedChangesAlert } from '../shared/UnsavedChangesAlert';
import { UnsavedChangesGuard } from '../shared/UnsavedChangesGuard';
import { useToolsMode } from '../shared/useToolsMode';
import { CardQualityHints } from './CardQualityHints';
import { FormatLossNotice } from './FormatLossNotice';
import { NOTE_KINDS } from './noteDraft';
import { useCardEditor, useEditorSource, type EditorSource } from './useCardEditor';

const text = reviewStudyText.editor;
const shared = t.decks.editor;
/** Cuántas tarjetas del mazo se pintan de entrada. Un mazo importado puede traer miles */
const LIST_STEP = 60;

/** El texto de un lado de la tarjeta. En una con hueco se lee la frase completa, sin las llaves */
function plain(html: string): string {
  return htmlToText(html)
    .replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
const titleOf = (note: Note) => plain(note.kind === 'cloze' ? note.text : note.front);
function shortTitle(note: Note): string {
  const title = titleOf(note);
  return title.length > 60 ? `${title.slice(0, 57)}…` : title;
}

/** Con ratón hay teclado de verdad. En el teléfono poner el foco en un campo abre el suyo y tapa la mitad */
const finePointer = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;

export function CardEditorScreen() {
  return (
    <RequireSession screen="review">
      {(session) => <EditorAccess session={session} />}
    </RequireSession>
  );
}

function EditorAccess({ session }: { session: ReadySession }) {
  const tools = useToolsMode(session.user.id);
  if (tools.mode === 'open') return <EditorLoader session={session} />;
  // Sin un curso activo los mazos quedan en consulta, así que aquí no se escribe
  return (
    <>
      <ScreenHeader title={text.newTitle} />
      {tools.mode === 'unknown' && !tools.failed ? (
        <LoadingState label={text.loading} />
      ) : (
        <ToolsModeNotice tool="mazos" state={tools} />
      )}
    </>
  );
}

function EditorLoader({ session }: { session: ReadySession }) {
  const [params, setParams] = useSearchParams();
  const source = useEditorSource(session);
  const noteId = params.get('nota');
  const deckId = params.get('mazo');
  if (source === undefined) {
    return (
      <>
        <ScreenHeader title={noteId ? text.editTitle : text.newTitle} />
        <LoadingState label={text.loading} />
      </>
    );
  }
  const note = noteId ? source.notes.find((entry) => entry.id === noteId) : undefined;
  if (noteId && (!note || isFromOutline(note))) {
    return (
      <>
        <ScreenHeader title={text.editTitle} />
        <div className="flex max-w-170 flex-col items-start gap-4">
          <p className="text-lg">{note ? t.outlines.fromOutline.note : text.missing}</p>
          <div className="flex flex-wrap gap-2">
            {note && isFromOutline(note) ? (
              <Button asChild>
                <Link to={`${screenPath('outlines')}?apunte=${encodeURIComponent(note.outlineId)}`}>
                  {t.outlines.fromOutline.open}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="light">
              <Link to="?" replace>
                {text.newTitle}
              </Link>
            </Button>
          </div>
        </div>
      </>
    );
  }
  // Sin mazo en la dirección se abre en el que tiene la tarjeta más nueva, que es en el que viene trabajando
  const wanted = note?.deckId ?? deckId ?? source.notes[0]?.deckId;
  const found = source.decks.find((entry) => entry.deck.id === wanted);
  return (
    <CardEditor
      session={session}
      source={source}
      deck={(found ?? source.decks[0])?.deck}
      deckMissing={found === undefined && deckId !== null}
      note={note}
      onGo={(next) => {
        setParams(next, { replace: true });
      }}
    />
  );
}

/** A dónde se quiere ir dentro de la pantalla. Espera si hay algo sin guardar */
type Go = Record<string, string>;

/** El título, el formulario y la lista. La lista no se vuelve a montar al abrir otra tarjeta, así conserva su lugar */
function CardEditor({
  session,
  source,
  deck,
  deckMissing,
  note,
  onGo,
}: {
  session: ReadySession;
  source: EditorSource;
  deck: Deck | undefined;
  /** El mazo que pide la dirección ya no está o no se puede cambiar */
  deckMissing: boolean;
  note: Note | undefined;
  onGo: (params: Go) => void;
}) {
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<Go | null>(null);
  const noteId = note?.id;
  const deckParams: Go = deck ? { mazo: deck.id } : {};

  // Otra tarjeta se abre arriba, y la lista puede estar muy abajo. En el teléfono el foco va al título, que no abre el
  // teclado. Con ratón ya lo tomó el primer campo del formulario
  const shown = useRef(noteId);
  useEffect(() => {
    if (shown.current === noteId) return;
    shown.current = noteId;
    const title = document.querySelector<HTMLElement>('#contenido h1');
    if (!finePointer()) title?.focus({ preventScroll: true });
    scrollToElement(title);
  }, [noteId]);

  const move = (next: Go) => {
    const { nota } = next;
    if (nota !== noteId) setPreview(false);
    onGo(next);
  };
  const go = (next: Go) => {
    if (dirty) setPending(next);
    else move(next);
  };
  const previewLabel = preview ? text.keepWriting : text.preview;

  return (
    <>
      <ScreenHeader
        title={note ? text.editTitle : text.newTitle}
        actions={
          <Button
            variant={preview ? 'tint' : 'ghost'}
            size="sm"
            className="min-h-touch min-w-touch text-primary-ink lg:min-h-9"
            onClick={() => {
              setPreview(!preview);
            }}
          >
            {preview ? <Pencil aria-hidden /> : <Eye aria-hidden />}
            {previewLabel}
          </Button>
        }
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
        <CardForm
          // Otra tarjeta es otro borrador. Cambiar de mazo con una nueva conserva lo escrito
          key={noteId ?? 'nueva'}
          session={session}
          source={source}
          deck={deck}
          deckMissing={deckMissing}
          note={note}
          preview={preview}
          onPreview={setPreview}
          onDirty={setDirty}
          go={go}
          move={move}
        />
        <DeckCards
          // Otro mazo empieza su lista desde arriba
          key={deck?.id ?? 'ninguno'}
          session={session}
          source={source}
          deck={deck}
          activeId={noteId}
          onEdit={(id) => {
            go({ ...deckParams, nota: id });
          }}
          onRemoved={(id) => {
            if (id === noteId) move(deckParams);
          }}
        />
      </div>
      <UnsavedChangesAlert
        open={pending !== null}
        text={shared.unsaved}
        onStay={() => {
          setPending(null);
        }}
        onLeave={() => {
          const next = pending;
          setPending(null);
          if (next) move(next);
        }}
      />
    </>
  );
}

function CardForm({
  session,
  source,
  deck,
  deckMissing,
  note,
  preview,
  onPreview,
  onDirty,
  go,
  move,
}: {
  session: ReadySession;
  source: EditorSource;
  deck: Deck | undefined;
  deckMissing: boolean;
  note: Note | undefined;
  preview: boolean;
  onPreview: (preview: boolean) => void;
  /** Avisa si hay algo sin guardar. Una función fija */
  onDirty: (dirty: boolean) => void;
  /** Ir a otro mazo o a otra tarjeta, preguntando antes si hay algo sin guardar */
  go: (params: Go) => void;
  /** Lo mismo sin preguntar */
  move: (params: Go) => void;
}) {
  const navigate = useNavigate();
  const editor = useCardEditor({ session, source, deck, note });
  const { draft, change, dirty, complete, saving, error } = editor;
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const first = useRef<HTMLTextAreaElement>(null);
  const second = useRef<HTMLTextAreaElement>(null);
  /** El campo que se enfoca al cerrar la vista previa, porque mientras está abierta no existe */
  const waiting = useRef<'first' | 'second' | null>(null);
  const kindName = useId();

  // Con teclado se empieza a escribir de una vez
  useEffect(() => {
    if (finePointer()) first.current?.focus();
  }, []);
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  useEffect(() => {
    if (preview || waiting.current === null) return;
    (waiting.current === 'first' ? first : second).current?.focus();
    waiting.current = null;
  }, [preview]);
  // Sale cuando lo escrito ya quedó guardado, así el aviso de cambios sin guardar no se atraviesa
  useEffect(() => {
    if (leaving && !dirty) void navigate(screenPath('review'));
  }, [leaving, dirty, navigate]);

  /** Cierra la vista previa, si está abierta, y pone el foco en el campo */
  const write = (field: 'first' | 'second') => {
    const target = (field === 'first' ? first : second).current;
    if (target) target.focus();
    else waiting.current = field;
    onPreview(false);
  };

  const submit = async (leave: boolean) => {
    if (!complete) {
      // Lo que falta casi siempre es la respuesta. El error dice qué es
      write(draft.kind !== 'cloze' && draft.front.trim() !== '' ? 'second' : 'first');
    }
    const saved = await editor.save();
    if (!saved) return;
    if (note) {
      showToast({ text: text.savedChanges });
      move({ mazo: saved.deckId });
      return;
    }
    showToast({ text: text.saved(saved.cards) });
    if (leave) setLeaving(true);
    else write('first');
  };

  const makeCloze = () => {
    const field = first.current;
    if (draft.kind !== 'cloze' || !field) return;
    const value = draft.text;
    let start = field.selectionStart;
    let end = field.selectionEnd;
    if (start === end) {
      // Sin selección toma la palabra donde está el cursor
      while (start > 0 && !/\s/.test(value[start - 1] ?? ' ')) start -= 1;
      while (end < value.length && !/\s/.test(value[end] ?? ' ')) end += 1;
    }
    while (start < end && /\s/.test(value[start] ?? '')) start += 1;
    while (end > start && /\s/.test(value[end - 1] ?? '')) end -= 1;
    const word = value.slice(start, end);
    field.focus();
    if (word === '' || /[{}]/.test(word)) {
      setNotice(text.clozeNothing);
      return;
    }
    const ordinal = Math.max(0, ...clozeOrdinals(value)) + 1;
    change({
      ...draft,
      text: `${value.slice(0, start)}{{c${ordinal}::${word}}}${value.slice(end)}`,
    });
    setNotice(text.clozeMade(word));
  };

  const cloze = draft.kind === 'cloze';
  const labels = cloze
    ? { front: text.clozeText, back: text.extra }
    : draft.kind === 'basic_reverse'
      ? { front: text.front, back: text.back }
      : { front: text.question, back: text.answer };
  const placeholders = cloze
    ? { front: text.clozePlaceholder, back: '' }
    : draft.kind === 'basic_reverse'
      ? { front: text.frontPlaceholder, back: text.backPlaceholder }
      : { front: text.questionPlaceholder, back: text.answerPlaceholder };
  const values =
    draft.kind === 'cloze'
      ? { front: draft.text, back: draft.extra }
      : { front: draft.front, back: draft.back };
  const setFront = (value: string) => {
    setNotice(null);
    change(draft.kind === 'cloze' ? { ...draft, text: value } : { ...draft, front: value });
  };
  const setBack = (value: string) => {
    change(draft.kind === 'cloze' ? { ...draft, extra: value } : { ...draft, back: value });
  };
  const count = draft.kind === 'basic' ? 0 : cardOrdinals(draft).length;

  return (
    <>
      <form
        // Va al centro de lo que deja la lista, así el hueco no queda todo de un lado
        className="mx-auto flex w-full max-w-170 min-w-0 flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          void submit(false);
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DeckMenu
            source={source}
            deck={deck}
            onPick={(id) => {
              // Una nueva se lleva lo escrito al otro mazo. Una que se edita se queda en el suyo
              if (note) go({ mazo: id });
              else move({ mazo: id });
            }}
          />
          <fieldset className="max-sm:w-full">
            <legend className="sr-only">{text.kind}</legend>
            {/* En el teléfono son tres partes iguales con el nombre en dos renglones, porque en uno solo no caben */}
            <div className={cn(segmentedList, 'max-sm:grid max-sm:grid-cols-3 max-sm:rounded-lg')}>
              {NOTE_KINDS.map((kind) => (
                <label
                  key={kind}
                  className={segmentedItem(
                    draft.kind === kind,
                    'grow cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus max-sm:min-h-touch max-sm:rounded-[1rem] max-sm:px-2 max-sm:text-center max-sm:leading-tight',
                  )}
                >
                  <input
                    type="radio"
                    name={kindName}
                    className="sr-only"
                    checked={draft.kind === kind}
                    onChange={() => {
                      setNotice(null);
                      change(convertDraft(draft, kind));
                    }}
                  />
                  {text.kinds[kind]}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        {deckMissing ? (
          <p role="status" className="text-base text-fg-muted">
            {text.deckMissing(deck?.name ?? text.firstDeck)}
          </p>
        ) : null}

        {preview ? (
          <CardPreview key={draft.kind} draft={draft} placeholders={placeholders} />
        ) : (
          <div className="flex min-h-85 flex-col rounded-xl border border-line-strong bg-surface focus-within:border-indicator has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-offset-2 has-[textarea:focus-visible]:outline-focus">
            <Face
              fieldRef={first}
              label={labels.front}
              placeholder={placeholders.front}
              value={values.front}
              onChange={setFront}
              className="text-[1.375rem] leading-snug font-semibold"
            />
            <hr className="mx-5 border-line sm:mx-7" />
            <Face
              fieldRef={second}
              label={labels.back}
              placeholder={placeholders.back}
              value={values.back}
              onChange={setBack}
              className="text-[1.1875rem] leading-relaxed"
            />
          </div>
        )}

        {cloze && !preview ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button type="button" variant="tint" onClick={makeCloze}>
              {text.makeCloze}
            </Button>
            <p className="text-base text-fg-muted">{text.clozeHint}</p>
          </div>
        ) : null}
        <p role="status" className="text-base text-fg-muted empty:hidden">
          {notice ??
            (cloze ? (count > 0 ? text.clozeCount(count) : '') : count > 1 ? text.twoCards : '')}
        </p>
        {note ? <FormatLossNotice note={note} /> : null}
        <CardQualityHints issues={editor.issues} duplicates={editor.duplicates} />
        {error ? (
          <p role="alert" className="text-base font-semibold text-danger">
            {error === 'save' ? shared.saveError : shared.errors[error]}
          </p>
        ) : null}

        <p className="hidden flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-muted lg:flex">
          {cloze ? null : (
            <span>
              <Kbd>{text.tabKey}</Kbd> {text.tabHint}
            </span>
          )}
          <span>
            <Kbd>{text.ctrlKey}</Kbd> <Kbd>{text.enterKey}</Kbd>{' '}
            {note ? text.enterHintEdit : text.enterHintNew}
          </span>
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" disabled={editor.blank || saving} aria-keyshortcuts="Control+Enter">
            {note ? shared.saveChanges : text.saveAndNew}
          </Button>
          {note ? (
            <Button
              type="button"
              variant="light"
              onClick={() => {
                go(deck ? { mazo: deck.id } : {});
              }}
            >
              {shared.cancel}
            </Button>
          ) : (
            <Button
              type="button"
              variant="light"
              disabled={editor.blank || saving}
              onClick={() => {
                void submit(true);
              }}
            >
              {text.save}
            </Button>
          )}
        </div>
      </form>
      <UnsavedChangesGuard dirty={dirty} text={shared.unsaved} />
    </>
  );
}

function Face({
  fieldRef,
  label,
  placeholder,
  value,
  onChange,
  className,
}: {
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  className: string;
}) {
  const id = useId();
  return (
    <div className="group flex flex-1 flex-col gap-1 px-5 py-4 sm:px-7 sm:py-5">
      <label
        htmlFor={id}
        className="text-base font-semibold text-fg-muted group-focus-within:text-primary-ink"
      >
        {label}
      </label>
      <textarea
        ref={fieldRef}
        id={id}
        value={value}
        placeholder={placeholder}
        maxLength={FIELD_MAX}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={cn(
          // El anillo del foco va en la tarjeta completa y la etiqueta en azul dice en qué lado se escribe
          'field-sizing-content min-h-22 w-full flex-1 resize-none bg-transparent outline-none placeholder:font-normal placeholder:text-fg-muted',
          className,
        )}
      />
    </div>
  );
}

function DeckMenu({
  source,
  deck,
  onPick,
}: {
  source: EditorSource;
  deck: Deck | undefined;
  onPick: (deckId: string) => void;
}) {
  const name = deck?.name ?? text.firstDeck;
  if (source.decks.length < 2) {
    return (
      <p className="flex min-h-touch min-w-0 items-center gap-2.5 text-lg font-semibold">
        <Layers aria-hidden className="size-4.5 shrink-0 text-fg-muted" />
        <span className="sr-only">{text.deckLabel}</span>
        <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
      </p>
    );
  }
  return (
    <Menu
      align="start"
      trigger={
        <Button
          type="button"
          variant="light"
          aria-label={text.deck(name)}
          className="max-w-full min-w-0 max-sm:w-full max-sm:justify-between"
        >
          <Layers aria-hidden />
          <span className="min-w-0 truncate">{name}</span>
          <ChevronDown aria-hidden />
        </Button>
      }
    >
      {source.decks.map((entry) => (
        <MenuCheckItem
          key={entry.deck.id}
          checked={entry.deck.id === deck?.id}
          onSelect={() => {
            onPick(entry.deck.id);
          }}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {deckIndent(entry.depth)}
            {entry.deck.name}
          </span>
        </MenuCheckItem>
      ))}
    </Menu>
  );
}

/** La tarjeta como saldrá al repasar. Se voltea tocándola o con su botón */
function CardPreview({
  draft,
  placeholders,
}: {
  draft: NoteDraft;
  placeholders: { front: string; back: string };
}) {
  const [flipped, setFlipped] = useState(false);
  const [index, setIndex] = useState(0);
  const filled: NoteDraft =
    draft.kind === 'cloze'
      ? { ...draft, text: draft.text.trim() || placeholders.front }
      : {
          ...draft,
          front: draft.front.trim() || placeholders.front,
          back: draft.back.trim() || placeholders.back,
        };
  const note = manualNoteOf({
    existing: undefined,
    deckId: '',
    draft: filled,
    tags: [],
    outline: null,
    edited: false,
    stamp: '',
  });
  const ordinals = cardOrdinals(filled);
  const at = Math.min(index, Math.max(0, ordinals.length - 1));
  const faces = cardFaces(note, ordinals[at] ?? 0);
  return (
    <div className="flex flex-col gap-3">
      {/* Tocar la tarjeta es un atajo del botón de abajo, que es el que usan el teclado y el lector de pantalla */}
      <div
        key={`${at}-${String(flipped)}`}
        onClick={() => {
          setFlipped(!flipped);
        }}
        className="animate-card-turn flex min-h-85 cursor-pointer flex-col items-center justify-center gap-4 rounded-xl border border-line-strong bg-surface p-6 text-center [overflow-wrap:anywhere]"
      >
        <CardHtml
          html={faces.front}
          className={cn(
            flipped
              ? 'text-xl font-medium text-fg-muted'
              : 'max-w-[24ch] text-[1.5rem] leading-tight font-bold text-heading sm:text-[1.875rem] sm:leading-tight',
          )}
        />
        {flipped ? (
          <>
            <span aria-hidden className="h-0.5 w-12 rounded-full bg-line-strong" />
            <CardHtml
              html={faces.back}
              className="max-w-[34ch] text-[1.375rem] leading-snug font-semibold"
            />
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setFlipped(!flipped);
          }}
        >
          {flipped ? text.showQuestion : text.showAnswer}
        </Button>
        {ordinals.length > 1 ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setFlipped(false);
              setIndex((at + 1) % ordinals.length);
            }}
          >
            {text.nextPreview}
            <span className="font-normal text-fg-muted">
              {text.previewCard(at + 1, ordinals.length)}
            </span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Las tarjetas del mazo, la más nueva arriba. Tocar una la abre para editarla */
function DeckCards({
  session,
  source,
  deck,
  activeId,
  onEdit,
  onRemoved,
}: {
  session: ReadySession;
  source: EditorSource;
  deck: Deck | undefined;
  activeId: string | undefined;
  onEdit: (noteId: string) => void;
  onRemoved: (noteId: string) => void;
}) {
  const api = useDataApi();
  const [limit, setLimit] = useState(LIST_STEP);
  const [removing, setRemoving] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const notes = deck ? source.notes.filter((note) => note.deckId === deck.id) : [];

  const remove = async (note: Note) => {
    setBusy(true);
    try {
      await deleteManualNote(api, session.user, note.id);
      setRemoving(null);
      showToast({ text: text.removed });
      onRemoved(note.id);
      // El botón que abrió el diálogo ya no está
      heading.current?.focus();
    } catch {
      setRemoving(null);
      showToast({ text: text.removeFailed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      // En computadora la columna mide lo que la ventana, sin la barra ni los márgenes del marco, y solo se desplaza la lista
      className="flex min-w-0 flex-col gap-3 border-line max-lg:border-t max-lg:pt-6 lg:sticky lg:top-6 lg:h-[calc(100dvh-8.25rem)] lg:min-h-80 lg:border-l lg:pl-6"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2
          ref={heading}
          id={headingId}
          tabIndex={-1}
          className="text-xl font-bold text-heading outline-none"
        >
          {text.list}
        </h2>
        <p className="text-base text-fg-muted tabular-nums">
          {shared.cards(deck ? (source.cardCount.get(deck.id) ?? 0) : 0)}
        </p>
      </div>
      {notes.length === 0 ? <p className="text-base text-fg-muted">{shared.empty}</p> : null}
      <div className="flex min-w-0 flex-col gap-3 lg:-mx-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:p-1">
        <ul className="flex flex-col divide-y divide-line">
          {notes.slice(0, limit).map((note) => {
            const title = shortTitle(note);
            const fromOutline = isFromOutline(note);
            const body = (
              <>
                <span className="line-clamp-2 text-base leading-snug font-semibold">
                  {titleOf(note)}
                </span>
                <span className="line-clamp-1 text-sm text-fg-muted">
                  {note.kind === 'cloze' ? text.cloze : plain(note.back)}
                </span>
              </>
            );
            const row =
              'flex min-h-touch min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-md px-2 py-2.5 text-left [overflow-wrap:anywhere] hover:bg-muted';
            return (
              <li key={note.id} className="flex items-center gap-1 py-1">
                {fromOutline ? (
                  // Se cambia en su apunte, que es quien la sincroniza
                  <Link
                    to={`${screenPath('outlines')}?apunte=${encodeURIComponent(note.outlineId)}`}
                    className={row}
                  >
                    {body}
                    <span className="text-sm font-semibold text-primary-ink">
                      {t.outlines.fromOutline.open}
                    </span>
                  </Link>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-label={shared.editNote(title)}
                      aria-current={note.id === activeId ? 'true' : undefined}
                      className={cn(row, note.id === activeId && 'bg-primary-soft')}
                      onClick={() => {
                        if (note.id !== activeId) onEdit(note.id);
                      }}
                    >
                      {body}
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={shared.deleteNote(title)}
                      className="shrink-0 text-fg-muted hover:text-danger"
                      onClick={() => {
                        setRemoving(note);
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {notes.length > limit ? (
          <Button
            type="button"
            variant="light"
            className="self-start"
            onClick={() => {
              setLimit(limit + LIST_STEP);
            }}
          >
            {text.more}
          </Button>
        ) : null}
      </div>
      {isFeatureEnabled('fileCards') ? (
        <Link
          to={fileCardsPaths.index}
          className="flex min-h-touch items-center gap-2 self-start text-base font-semibold text-primary-ink hover:underline"
        >
          <FileText aria-hidden className="size-4" />
          {text.fromFile}
        </Link>
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        title={text.removeTitle}
        body={removing ? text.removeBody(shortTitle(removing)) : ''}
        confirmLabel={text.remove}
        cancelLabel={text.keep}
        danger
        busy={busy}
        onConfirm={() => {
          if (removing) void remove(removing);
        }}
        onCancel={() => {
          setRemoving(null);
        }}
      />
    </section>
  );
}
