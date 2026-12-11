// Pestaña Transcripción de la clase (docs/TRANSCRIPCION.md), tras la bandera lessonTranscript y con carga diferida.
// Lista las frases de la parte que suena con su minuto. Tocar una frase lleva el video a ese minuto con el reloj de la
// clase y ofrece mandarla a tarjeta o a apuntes con su minuto (lessonStudyActions). Seleccionar parte del texto ofrece
// lo mismo con lo seleccionado. Resalta la frase que suena y la mantiene a la vista solo mientras el alumno no se haya
// ido a leer otra parte. El texto sale solo de lesson_transcript, que revisa el acceso. Sin IA
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useDataApi } from '@/data/context';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import {
  FIELD_MAX,
  validateDraft,
  type DraftError,
  type NoteDraft,
} from '@/data/usecases/manualDecks';
import { formatLessonClock } from '@/engines/lessonMoments';
import { highlightParts, searchCues, segmentAt, TRANSCRIPT_LIMITS } from '@/engines/transcript';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { cn } from '@/ui/cn';
import { EmptyState, ErrorState, LoadingState } from '@/ui/states/states';
import { NoteDraftFields } from '../decks/NoteDraftFields';
import type { ReadySession } from '../shared/RequireSession';
import { useToolsAccess, type UseToolsAccessOptions } from '../shared/useToolsAccess';
import { useLessonClock } from '../video/useLessonClock';
import { useLessonStudyActions } from './lessonStudyActions';
import { defaultLoadTranscript, type LoadTranscript, type TranscriptSegment } from './transcript';

const text = lessonLaneText.transcript;
/** Cada cuánto se pregunta al reloj qué suena. El reloj no avisa, vive en una ref */
const TICK_MS = 400;
/** Después de que el alumno mueve la lista con la rueda, el dedo o el teclado, no se le mueve por este tiempo */
const HANDS_OFF_MS = 4000;
const CARD_KINDS = ['basic', 'cloze'] as const;

/** La respuesta de una lectura, con la llave de lo que se pidió. Otra llave es que todavía se está cargando */
interface Loaded {
  key: string;
  result: Awaited<ReturnType<LoadTranscript>>;
}

/** Lo que se va a mandar, una frase o una selección, con su minuto */
interface Excerpt {
  text: string;
  start: number;
  end: number;
}

type Notice = { kind: 'ok' | 'error'; text: string } | null;

const clockOf = (seconds: number) => formatLessonClock(seconds);

/** El primer ancestro que se desplaza solo, o null si es la página */
function scrollParent(element: HTMLElement | null): HTMLElement | null {
  let node = element?.parentElement ?? null;
  while (node && node !== document.body) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight)
      return node;
    node = node.parentElement;
  }
  return null;
}

/** La franja visible donde vive la lista. En la página, debajo del video fijo del teléfono */
function visibleBand(container: HTMLElement | null): { top: number; bottom: number } {
  if (container) {
    const rect = container.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom };
  }
  const video = document.querySelector('[data-lesson-video]');
  const top = video ? Math.max(0, video.getBoundingClientRect().bottom) : 0;
  return { top, bottom: window.innerHeight };
}

function isInBand(element: Element, band: { top: number; bottom: number }): boolean {
  const rect = element.getBoundingClientRect();
  return rect.bottom > band.top && rect.top < band.bottom;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Lleva el renglón a un tercio de la franja visible */
function bringIntoBand(row: HTMLElement, container: HTMLElement | null): void {
  const band = visibleBand(container);
  const delta = row.getBoundingClientRect().top - (band.top + (band.bottom - band.top) / 3);
  const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
  if (container) container.scrollBy({ top: delta, behavior });
  else window.scrollBy({ top: delta, behavior });
}

export function LessonTranscriptPanel({
  session,
  context,
  part,
  load = defaultLoadTranscript,
  toolsOptions,
}: {
  session: ReadySession;
  /** Debe ser estable entre pinturas */
  context: LessonContext;
  /** La parte del video que está en el reproductor */
  part: number;
  load?: LoadTranscript;
  toolsOptions?: UseToolsAccessOptions;
}) {
  const lessonId = context.lessonId;
  const [tick, setTick] = useState(0);
  const requestKey = `${lessonId}:${String(part)}:${String(tick)}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let stopped = false;
    const key = `${lessonId}:${String(part)}:${String(tick)}`;
    void loadRef.current(lessonId, part).then(
      (result) => {
        if (!stopped) setLoaded({ key, result });
      },
      () => {
        if (!stopped) setLoaded({ key, result: { ok: false, reason: 'failed' } });
      },
    );
    return () => {
      stopped = true;
    };
  }, [lessonId, part, tick]);

  if (loaded?.key !== requestKey) return <LoadingState label={text.loading} />;
  const state = loaded.result;
  if (!state.ok) {
    const failures: Record<typeof state.reason, ReactNode> = {
      none: <EmptyState title={text.none} description={text.noneHint} />,
      no_access: <EmptyState title={text.noAccessTitle} description={text.noAccessBody} />,
      device: <ErrorState title={text.deviceTitle} description={text.deviceBody} />,
      failed: (
        <ErrorState
          title={text.failedTitle}
          description={text.failedBody}
          onRetry={() => {
            setTick((value) => value + 1);
          }}
        />
      ),
    };
    return <>{failures[state.reason]}</>;
  }
  return (
    <TranscriptReader
      session={session}
      context={context}
      part={part}
      segments={state.segments}
      corrected={state.corrected}
      {...(toolsOptions ? { toolsOptions } : {})}
    />
  );
}

function TranscriptReader({
  session,
  context,
  part,
  segments,
  corrected,
  toolsOptions,
}: {
  session: ReadySession;
  context: LessonContext;
  part: number;
  segments: TranscriptSegment[];
  corrected: boolean;
  toolsOptions?: UseToolsAccessOptions;
}) {
  const { repos } = useDataApi();
  const clock = useLessonClock();
  const actions = useLessonStudyActions(repos, session.user, context);
  const tools = useToolsAccess(session.user.id, toolsOptions);
  const canSend = tools.open === true;

  const listRef = useRef<HTMLOListElement | null>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [chosen, setChosen] = useState<number | null>(null);
  const [selection, setSelection] = useState<Excerpt | null>(null);
  const [cardFrom, setCardFrom] = useState<Excerpt | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [detached, setDetached] = useState(false);
  const lastHands = useRef(0);
  const previousActive = useRef(-1);

  const searching = query.trim().length >= TRANSCRIPT_LIMITS.minQueryChars;
  const hits = useMemo(
    () => (searching ? searchCues(segments, query) : null),
    [segments, query, searching],
  );
  const shown = useMemo(() => hits ?? segments.map((_, index) => index), [hits, segments]);

  // Qué suena. Solo cambia el estado cuando cambia la frase
  useEffect(() => {
    const read = () => {
      const now = clock.now();
      const next = now?.part === part ? segmentAt(segments, now.seconds) : -1;
      setActive((current) => (current === next ? current : next));
    };
    read();
    const timer = window.setInterval(read, TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [clock, part, segments]);

  // La rueda, el dedo o las teclas de desplazamiento dicen que el alumno está leyendo por su cuenta
  useEffect(() => {
    const mark = () => {
      lastHands.current = Date.now();
    };
    const onKey = (event: KeyboardEvent) => {
      if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(event.key))
        mark();
    };
    window.addEventListener('wheel', mark, { passive: true });
    window.addEventListener('touchmove', mark, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('wheel', mark);
      window.removeEventListener('touchmove', mark);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const rowOf = useCallback(
    (index: number): HTMLElement | null =>
      listRef.current?.querySelector<HTMLElement>(`[data-segment-index="${String(index)}"]`) ??
      null,
    [],
  );

  // Seguir lo que suena sin robar el desplazamiento. Si la frase anterior ya no estaba a la vista, el alumno se fue a
  // leer otra parte y no se le mueve. Entonces sale el botón Ir a lo que suena
  useEffect(() => {
    const before = previousActive.current;
    previousActive.current = active;
    if (active < 0 || searching || before === active) return;
    const row = rowOf(active);
    const list = listRef.current;
    if (!row || !list) return;
    const container = scrollParent(list);
    const band = visibleBand(container);
    const previousRow = before >= 0 ? rowOf(before) : null;
    const wasFollowing = previousRow ? isInBand(previousRow, band) : isInBand(list, band);
    if (!wasFollowing || Date.now() - lastHands.current < HANDS_OFF_MS) {
      setDetached(!isInBand(row, band));
      return;
    }
    setDetached(false);
    const rect = row.getBoundingClientRect();
    if (rect.top < band.top || rect.bottom > band.bottom) bringIntoBand(row, container);
  }, [active, searching, rowOf]);

  // Lo seleccionado dentro de la lista, con el minuto de la primera frase y el fin de la última
  useEffect(() => {
    const onChange = () => {
      const current = document.getSelection();
      const list = listRef.current;
      if (!current || current.isCollapsed || !list) {
        setSelection(null);
        return;
      }
      const indexOf = (node: Node | null): number | null => {
        const element = node instanceof Element ? node : (node?.parentElement ?? null);
        const row = element?.closest<HTMLElement>('[data-segment-index]');
        if (!row || !list.contains(row)) return null;
        const value = Number(row.dataset.segmentIndex);
        return Number.isInteger(value) ? value : null;
      };
      const from = indexOf(current.anchorNode);
      const to = indexOf(current.focusNode);
      const picked = current.toString().replace(/\s+/g, ' ').trim();
      if (from === null || to === null || picked === '') {
        setSelection(null);
        return;
      }
      const first = segments[Math.min(from, to)];
      const last = segments[Math.max(from, to)];
      if (!first || !last) {
        setSelection(null);
        return;
      }
      setSelection({ text: picked.slice(0, FIELD_MAX), start: first.start, end: last.end });
    };
    document.addEventListener('selectionchange', onChange);
    return () => {
      document.removeEventListener('selectionchange', onChange);
    };
  }, [segments]);

  const seek = useCallback(
    (index: number) => {
      const segment = segments[index];
      if (!segment) return;
      setChosen(index);
      clock.seek({ part, seconds: segment.start });
    },
    [clock, part, segments],
  );

  const sendToNotes = useCallback(
    async (excerpt: Excerpt) => {
      setNotice(null);
      const at = { part, seconds: Math.floor(excerpt.start) };
      const result = await actions.addNoteLine(excerpt.text, at);
      setNotice(
        result.ok
          ? { kind: 'ok', text: text.noteSaved(clockOf(excerpt.start)) }
          : { kind: 'error', text: text.noteFailed },
      );
    },
    [actions, part],
  );

  const openCard = useCallback((excerpt: Excerpt) => {
    setNotice(null);
    setCardFrom(excerpt);
  }, []);

  // Los botones de cada frase. Estables, para que la memo de los renglones sirva
  const cardFromRow = useCallback(
    (index: number) => {
      const segment = segments[index];
      if (segment) openCard({ text: segment.text, start: segment.start, end: segment.end });
    },
    [segments, openCard],
  );
  const notesFromRow = useCallback(
    (index: number) => {
      const segment = segments[index];
      if (segment) void sendToNotes({ text: segment.text, start: segment.start, end: segment.end });
    },
    [segments, sendToNotes],
  );

  const follow = () => {
    const row = active >= 0 ? rowOf(active) : null;
    if (!row || !listRef.current) return;
    lastHands.current = 0;
    setDetached(false);
    bringIntoBand(row, scrollParent(listRef.current));
  };

  return (
    <div className="flex flex-col gap-4">
      {corrected ? null : (
        <div role="note" className="rounded-md bg-warning-soft p-3 text-sm text-fg">
          <p className="font-semibold">{text.uncorrected}</p>
          <p>{text.uncorrectedHint}</p>
        </div>
      )}

      <TextField
        type="search"
        label={text.searchLabel}
        hint={text.searchHint}
        value={query}
        maxLength={80}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="min-h-5 text-sm text-fg-muted">
          {hits ? (hits.length === 0 ? text.noResults : text.results(hits.length)) : ''}
        </p>
        {query !== '' ? (
          <Button
            variant="link"
            size="sm"
            onClick={() => {
              setQuery('');
            }}
          >
            {text.clearSearch}
          </Button>
        ) : null}
      </div>

      {canSend ? (
        <p className="text-sm text-fg-muted">{text.howTo}</p>
      ) : tools.open === false ? (
        <p className="text-sm text-fg-muted">
          {text.toolsLocked}{' '}
          <Link
            className="font-semibold text-primary-ink underline"
            to={contentLaneText.paths.store}
          >
            {contentLaneText.toolsLock.goToStore}
          </Link>
        </p>
      ) : null}

      {canSend && selection ? (
        <section
          aria-label={text.selectionTitle}
          className="flex flex-col gap-2 rounded-md border border-line bg-surface p-3"
        >
          <p className="text-sm font-semibold text-fg">
            {text.selectionTitle} · {clockOf(selection.start)}
          </p>
          <p className="line-clamp-3 text-sm text-fg">{selection.text}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              // Que el clic no quite la selección antes de leerla
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                openCard(selection);
              }}
            >
              {text.selectionCard}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                void sendToNotes(selection);
              }}
            >
              {text.selectionNotes}
            </Button>
          </div>
        </section>
      ) : null}

      <p
        role="status"
        className={cn(
          'min-h-5 text-sm font-medium',
          notice?.kind === 'error' ? 'text-danger' : 'text-success',
        )}
      >
        {notice?.text ?? ''}
      </p>

      {cardFrom ? (
        <CardComposer
          key={`${String(cardFrom.start)}-${cardFrom.text}`}
          excerpt={cardFrom}
          onCancel={() => {
            setCardFrom(null);
          }}
          onSave={async (draft) => {
            const result = await actions.addCard(draft, {
              part,
              seconds: Math.floor(cardFrom.start),
            });
            if (result.ok) {
              setCardFrom(null);
              setNotice({ kind: 'ok', text: text.card.saved(clockOf(cardFrom.start)) });
            }
            return result.ok ? null : result.error;
          }}
        />
      ) : null}

      {detached && active >= 0 && !searching ? (
        <Button variant="secondary" size="sm" className="self-start" onClick={follow}>
          {text.follow}
        </Button>
      ) : null}

      <ol
        ref={listRef}
        aria-label={text.listLabel}
        className="m-0 flex list-none flex-col gap-1 p-0"
      >
        {shown.map((index) => {
          const segment = segments[index];
          if (!segment) return null;
          return (
            <SegmentRow
              key={segment.id}
              index={index}
              segment={segment}
              active={index === active}
              chosen={index === chosen}
              query={searching ? query : ''}
              canSend={canSend}
              onSeek={seek}
              onCard={cardFromRow}
              onNotes={notesFromRow}
            />
          );
        })}
      </ol>
    </div>
  );
}

/** Una frase. Memoizada, así resaltar la que suena solo vuelve a pintar dos renglones */
const SegmentRow = memo(function SegmentRow({
  index,
  segment,
  active,
  chosen,
  query,
  canSend,
  onSeek,
  onCard,
  onNotes,
}: {
  index: number;
  segment: TranscriptSegment;
  active: boolean;
  chosen: boolean;
  query: string;
  canSend: boolean;
  onSeek: (index: number) => void;
  onCard: (index: number) => void;
  onNotes: (index: number) => void;
}) {
  const clock = clockOf(segment.start);
  const parts = useMemo(() => highlightParts(segment.text, query), [segment.text, query]);
  return (
    <li
      data-segment-index={index}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'flex flex-col gap-2 rounded-md border-l-4 px-2 py-1.5',
        active ? 'border-indicator bg-primary-soft' : 'border-transparent',
      )}
    >
      <div className="flex items-start gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0 font-mono tabular-nums"
          aria-label={active ? `${text.goTo(clock)}, ${text.nowPlaying}` : text.goTo(clock)}
          onClick={() => {
            onSeek(index);
          }}
        >
          {clock}
        </Button>
        {/* El texto no va dentro de un botón para que se pueda seleccionar. Un clic sin seleccionar va al minuto */}
        <p
          className="min-w-0 flex-1 cursor-pointer py-1.5 text-sm break-words text-fg"
          onClick={() => {
            const current = document.getSelection();
            if (current && !current.isCollapsed) return;
            onSeek(index);
          }}
        >
          {parts.map((piece, at) =>
            piece.match ? (
              <mark key={at} className="rounded-sm bg-warning-soft text-fg">
                {piece.text}
              </mark>
            ) : (
              <span key={at}>{piece.text}</span>
            ),
          )}
        </p>
      </div>
      {chosen && canSend ? (
        <div className="flex flex-wrap gap-2 pl-2">
          <Button
            size="sm"
            variant="secondary"
            aria-label={text.toCardFor(clock)}
            onClick={() => {
              onCard(index);
            }}
          >
            {text.toCard}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            aria-label={text.toNotesFor(clock)}
            onClick={() => {
              onNotes(index);
            }}
          >
            {text.toNotes}
          </Button>
        </div>
      ) : null}
    </li>
  );
});

/** La tarjeta que nace de una frase. El texto va como respuesta y el alumno escribe la pregunta, o la cambia a hueco */
function CardComposer({
  excerpt,
  onCancel,
  onSave,
}: {
  excerpt: Excerpt;
  onCancel: () => void;
  onSave: (draft: NoteDraft) => Promise<DraftError | null>;
}) {
  const [draft, setDraft] = useState<NoteDraft>({ kind: 'basic', front: '', back: excerpt.text });
  const [error, setError] = useState<DraftError | 'save' | null>(null);
  const [saving, setSaving] = useState(false);
  const copy = text.card;

  const submit = async () => {
    if (saving) return;
    const problem = validateDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      const failed = await onSave(draft);
      setError(failed);
    } catch {
      setError('save');
    } finally {
      setSaving(false);
    }
  };

  const errorText =
    error === null ? null : error === 'save' ? copy.failed : t.decks.editor.errors[error];

  return (
    <form
      aria-labelledby="clase-transcripcion-tarjeta"
      className="flex flex-col gap-3 rounded-md border border-line bg-surface p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div>
        <h3 id="clase-transcripcion-tarjeta" className="font-semibold text-heading">
          {copy.title} · {clockOf(excerpt.start)}
        </h3>
        <p className="text-sm text-fg-muted">{copy.hint}</p>
      </div>
      <NoteDraftFields
        draft={draft}
        onChange={setDraft}
        kinds={CARD_KINDS}
        onKindChange={() => {
          setError(null);
        }}
      />
      {errorText ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {errorText}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? copy.saving : copy.save}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}
