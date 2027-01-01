// El campo de una línea de los apuntes por minuto. Enter guarda la nota con el minuto en que se empezó a escribir, no con
// el de cuando se terminó, porque mientras se escribe el video sigue. Debajo van Tarjeta, Duda y Minuto, la ayuda de marcas
// y atajos y el menú con lo demás. Lo que falta se dice en el renglón de abajo del campo, nunca con un aviso aparte
//
// Tab mete lo que se escribe dentro de la nota anterior y Mayús con Tab lo saca, como en el esquema. Solo cuando hay algo
// que mover. Si no, Tab sigue al botón de junto, así nadie queda atrapado en el campo
//
// Un salto de línea no cabe en una línea del apunte, así que lo pegado con saltos se junta con espacios
import { Bookmark, Clock, Ellipsis, Layers, Plus } from 'lucide-react';
import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { Link } from 'react-router';
import { normalizeMoment, type LessonMoment } from '@/engines/lessonMoments';
import { cardGap, type CardGap } from '@/engines/lessonTimeline';
import { OUTLINE_LIMITS } from '@/engines/outlineLimits';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Bubble, Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { guideHref } from '../outlines/outlineNav';
import { useLessonClock } from '../video/useLessonClock';
import type { AddDoubtResult } from './doubts';
import { momentClock } from './momentLabel';
import { EMPTY_NOTE, type NoteDraft, type NoteDraftMemory } from './noteDraftMemory';
import { notePreview } from './notePreview';
import { ShortcutList } from './ShortcutList';
import { MENU_FITS } from './menuFits';
import { useLessonMinute } from './useLessonMinute';
import { useLessonShortcuts } from './useLessonShortcuts';

const text = lessonStudyPanelText.composer;
const help = lessonStudyPanelText.help;
const notes = lessonLaneText.notes;

/** Lo que se queda a la vista un aviso de algo que ya quedó hecho */
const PASSING_MS = 8000;
/** Hasta dónde crece el campo antes de tener su propio desplazamiento */
const MAX_HEIGHT = 96;

/** Qué pedir cuando a una tarjeta le falta algo */
const GAP_HINT: Record<Exclude<CardGap, 'complete' | 'none' | 'below'>, string> = {
  answer: text.writeAnswer,
  question: text.writeQuestion,
};

export interface NewNote {
  text: string;
  at: LessonMoment | null;
  /** La nota de la que cuelga, o null si va en el primer nivel */
  under: string | null;
}

/** Lo que la lista le pide al campo */
export interface NoteComposerHandle {
  focus: () => void;
  /** La siguiente nota va dentro de esta, con lo que se dice de por qué */
  aim: (under: { id: string; label: string }, hint: string) => void;
  /** Esa nota ya no está */
  release: (id: string) => void;
}

/** El minuto de la nota, o el del video mientras no se empieza a escribir. Solo se ve, el lector lo oye en la ayuda */
function MinuteChip({ at, rail }: { at: LessonMoment | null; rail: boolean }) {
  const clock = useLessonMinute((now) => {
    const shown = at ?? now;
    return shown === null ? null : momentClock(normalizeMoment(shown));
  });
  if (clock === null) return null;
  return (
    <span
      aria-hidden
      // A la altura del primer renglón, que con el dedo es más alto
      className={cn(
        'inline-flex h-6 shrink-0 items-center rounded-full bg-primary-soft px-2 text-xs font-semibold text-heading tabular-nums',
        rail ? 'mb-1.5 pointer-coarse:mb-2.5' : 'mb-2.5',
      )}
    >
      {clock}
    </span>
  );
}

export function NoteComposer({
  ref,
  memory,
  stillThere,
  rail,
  shortcuts,
  onAdd,
  onDoubt,
  nestTarget,
  history,
  doubtHint,
  whatsapp,
}: {
  ref?: Ref<NoteComposerHandle>;
  memory: NoteDraftMemory;
  /** Si una nota sigue en el apunte. Pudo borrarse en el esquema mientras el campo no estaba */
  stillThere: (id: string) => boolean;
  /** El panel de computadora, que también sale en una tableta acostada. En el teléfono y con el dedo todo mide 44 px */
  rail: boolean;
  /** Los atajos de tarjeta, duda y minuto */
  shortcuts: boolean;
  /** Agrega la nota y devuelve su id, o null si el apunte ya no admite otra línea */
  onAdd: (note: NewNote) => string | null;
  onDoubt: (text: string, at: LessonMoment | null) => AddDoubtResult;
  /** La nota dentro de la que quedaría la siguiente, o null si todavía no hay ninguna */
  nestTarget: () => { id: string; label: string } | null;
  history: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
  /** Lo que sigue después de guardar una duda */
  doubtHint: string;
  /** El botón verde, si el curso tiene seguimiento */
  whatsapp: ReactNode;
}) {
  const clock = useLessonClock();
  const hintId = useId();
  const form = useRef<HTMLFormElement | null>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  // Dónde poner el cursor en cuanto el texto nuevo esté en la página
  const cursor = useRef<number | null>(null);
  // Si del menú salió algo que escribir, al cerrarse el foco va al campo y no a los tres puntos
  const toField = useRef(false);
  const [draft, setDraft] = useState<NoteDraft>(() => {
    const kept = memory.read();
    return kept.under && !stillThere(kept.under.id) ? { ...kept, under: null } : kept;
  });
  const [hint, setHint] = useState<{ text: string; passing: boolean } | null>(null);

  const change = (next: NoteDraft) => {
    memory.write(next);
    setDraft(next);
  };
  const say = (message: string, passing = false) => {
    setHint({ text: message, passing });
  };

  useEffect(() => {
    if (!hint?.passing) return;
    const timer = window.setTimeout(() => {
      setHint(null);
    }, PASSING_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [hint]);

  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${String(Math.min(element.scrollHeight, MAX_HEIGHT))}px`;
    if (cursor.current === null) return;
    element.focus();
    element.setSelectionRange(cursor.current, cursor.current);
    cursor.current = null;
  }, [draft.text]);

  const now = (): LessonMoment | null => {
    const at = clock.now();
    return at === null ? null : normalizeMoment(at);
  };

  /** Cambia lo escrito. El minuto se pone con la primera letra y se quita si el campo queda vacío */
  const write = (value: string, caret: number | null = null) => {
    const next = value.slice(0, OUTLINE_LIMITS.maxFieldLength);
    cursor.current = caret;
    change({ ...draft, text: next, at: next.trim() === '' ? null : (draft.at ?? now()) });
  };

  const focus = () => {
    field.current?.focus();
  };

  useImperativeHandle(ref, () => ({
    focus,
    aim: (under, message) => {
      change({ ...draft, under });
      say(message);
      focus();
    },
    release: (id) => {
      if (draft.under?.id === id) change({ ...draft, under: null });
    },
  }));

  const add = (value: string, at: LessonMoment | null): boolean => {
    const id = onAdd({ text: value, at, under: draft.under?.id ?? null });
    if (id === null) {
      say(t.outlines.editor.limits.lines);
      return false;
    }
    // La respuesta de una tarjeta de varias líneas va abajo de ella, así que la siguiente nota se mete ahí
    const below = draft.under === null && cardGap(value, false) === 'below';
    change(below ? { ...EMPTY_NOTE, under: { id, label: notePreview(value) } } : EMPTY_NOTE);
    setHint(below ? { text: text.writeBelow, passing: false } : null);
    return true;
  };

  /** Guarda lo escrito. Una tarjeta a la que le falta un lado primero lo pide */
  const submit = () => {
    const value = draft.text.trim();
    focus();
    if (value === '') {
      say(text.emptyNote);
      return;
    }
    const gap = cardGap(value, false);
    if (gap === 'answer' || gap === 'question') {
      say(value.includes('{{') ? text.writeHole : GAP_HINT[gap]);
      return;
    }
    add(value, draft.at ?? now());
  };

  const makeCard = () => {
    const value = draft.text.trim();
    if (value !== '' && cardGap(value, false) === 'none') {
      const next = `${value} >> `;
      write(next, next.length);
      say(text.writeAnswer);
      return;
    }
    if (value === '') {
      focus();
      say(text.emptyCard);
      return;
    }
    submit();
  };

  const saveDoubt = () => {
    const value = draft.text.trim();
    focus();
    if (value === '') {
      say(text.emptyDoubt);
      return;
    }
    const at = draft.at ?? now();
    const result = onDoubt(value, at);
    if (result !== 'saved') {
      say(result === 'repeated' ? notes.doubtRepeated : notes.doubtFailed);
      return;
    }
    // La duda ya quedó. Si el apunte no admite otra línea, el texto se queda en el campo y se dice
    if (!add(value, at)) return;
    say(`${at ? notes.doubtSavedAt(momentClock(at)) : notes.doubtSaved}. ${doubtHint}`, true);
  };

  /** Con algo escrito cambia su minuto por el de ahora. Con el campo vacío deja una marca para regresar */
  const markMinute = () => {
    const at = now();
    focus();
    if (at === null) {
      say(text.noClock);
      return;
    }
    if (draft.text.trim() === '') {
      if (onAdd({ text: text.bookmark, at, under: null }) === null) {
        say(t.outlines.editor.limits.lines);
        return;
      }
    } else {
      change({ ...draft, at });
    }
    say(text.minuteSet(momentClock(at)), true);
  };

  const indent = () => {
    const under = nestTarget();
    if (under === null) {
      say(text.nowhereToNest);
      return;
    }
    change({ ...draft, under });
    setHint(null);
  };

  const outdent = () => {
    change({ ...draft, under: null });
    setHint(null);
  };

  /** Tab con algo escrito lo mete y Mayús con Tab lo saca. Devuelve si movió algo */
  const shift = (out: boolean): boolean => {
    if (out) {
      if (draft.under === null) return false;
      outdent();
      say(text.onItsOwn, true);
      return true;
    }
    if (draft.under !== null || draft.text.trim() === '' || nestTarget() === null) return false;
    indent();
    return true;
  };

  /** Mete algo donde está el cursor y lo deja offset letras adentro */
  const insert = (piece: string, offset: number) => {
    const element = field.current;
    const start = element?.selectionStart ?? draft.text.length;
    const end = element?.selectionEnd ?? start;
    const before = draft.text.slice(0, start);
    const gap = before === '' || /\s$/.test(before) ? '' : ' ';
    write(before + gap + piece + draft.text.slice(end), before.length + gap.length + offset);
  };

  /** Lo que se elige en el menú y sigue en el campo */
  const fromMenu = (action: () => void) => {
    toField.current = true;
    action();
  };

  useLessonShortcuts(
    {
      card: () => {
        makeCard();
        return true;
      },
      doubt: () => {
        saveDoubt();
        return true;
      },
      minute: () => {
        markMinute();
        return true;
      },
    },
    shortcuts,
    form,
  );

  const tool = cn(
    // En un teléfono de 320 px los botones aprietan su relleno, para que todo quede en un renglón
    'gap-1.5 px-3 @max-[18.5rem]:px-2 [&_svg]:size-4',
    rail ? 'pointer-coarse:min-h-touch' : 'min-h-touch',
  );
  const round = rail ? 'size-9 px-0 pointer-coarse:size-touch' : 'size-touch px-0';
  const shownHint = hint?.text ?? (draft.under ? text.under(draft.under.label) : '');

  return (
    <form
      ref={form}
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <p id={hintId} className="sr-only">
        {clock.available ? text.hint : text.hintNoClock}
      </p>
      <div className="flex items-end gap-2 rounded-[1.125rem] border border-line-strong bg-surface py-1.5 pr-1.5 pl-2.5 focus-within:border-indicator has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-offset-1 has-[textarea:focus-visible]:outline-focus">
        <MinuteChip at={draft.at} rail={rail} />
        <textarea
          ref={field}
          rows={1}
          value={draft.text}
          maxLength={OUTLINE_LIMITS.maxFieldLength}
          placeholder={text.label}
          aria-label={text.label}
          aria-describedby={hintId}
          enterKeyHint="done"
          className={cn(
            'min-w-0 flex-1 resize-none bg-transparent text-fg outline-none placeholder:text-fg-muted',
            rail
              ? 'min-h-9 py-2 text-lg leading-5 pointer-coarse:min-h-touch pointer-coarse:py-2.5 pointer-coarse:text-[max(1rem,16px)] pointer-coarse:leading-6'
              : // Con menos de 16 px Safari en iPhone acerca la página al tocar el campo, y en esta app text-base mide 13. El
                // tope de abajo cubre a quien eligió la letra chica
                'min-h-touch py-2.5 text-[max(1rem,16px)] leading-6',
          )}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            // Con Ctrl o Alt es un atajo de la clase. Con Mayús tampoco hay salto, porque una nota es una línea
            if (event.ctrlKey || event.altKey || event.metaKey) return;
            if (event.key === 'Tab') {
              if (shift(event.shiftKey)) event.preventDefault();
              return;
            }
            if (event.key !== 'Enter') return;
            event.preventDefault();
            submit();
          }}
          onChange={(event) => {
            setHint(null);
            write(event.target.value.replace(/\s*\n\s*/g, ' '));
          }}
        />
        <Button type="submit" size="sm" className={cn(round, 'shrink-0')} title={text.add}>
          <Plus aria-hidden />
          <span className="sr-only">{text.add}</span>
        </Button>
      </div>
      {/* Región viva. Siempre está en la página, así el lector de pantalla la anuncia */}
      <div className="flex items-center gap-2 text-sm text-fg-muted has-[>p:empty]:-mt-2">
        <p aria-live="polite" className="min-w-0 flex-1 wrap-anywhere">
          {shownHint}
        </p>
        {draft.under ? (
          <button
            type="button"
            className="min-h-touch shrink-0 px-1 font-semibold text-primary-ink underline underline-offset-4 lg:min-h-8 pointer-coarse:min-h-touch"
            onClick={() => {
              outdent();
              focus();
            }}
          >
            {text.outdent}
          </button>
        ) : null}
      </div>
      {/* Con poco ancho los tres botones se quedan solo con su palabra, para caber en un renglón */}
      <div className="@container">
        <div className="flex flex-wrap items-center gap-1.5 @max-[27rem]:[&>button_svg]:hidden @max-[18.5rem]:gap-1">
          <Button
            type="button"
            variant="light"
            size="sm"
            title={text.cardTitle}
            aria-keyshortcuts="Control+Enter"
            className={tool}
            onClick={makeCard}
          >
            <Layers aria-hidden />
            {text.card}
          </Button>
          <Button
            type="button"
            variant="light"
            size="sm"
            title={text.doubtTitle}
            aria-keyshortcuts="Alt+Enter"
            className={tool}
            onClick={saveDoubt}
          >
            <Bookmark aria-hidden />
            {text.doubt}
          </Button>
          <Button
            type="button"
            variant="light"
            size="sm"
            title={text.minuteTitle}
            aria-keyshortcuts="Control+Shift+Enter"
            className={tool}
            onClick={markMinute}
          >
            <Clock aria-hidden />
            {text.minute}
          </Button>
          <div className="ml-auto flex items-center gap-1">
            {whatsapp}
            <Bubble
              label={help.open}
              side="top"
              align="end"
              className="sm:w-[min(34rem,calc(100vw-1rem))]"
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={cn(
                    round,
                    whatsapp
                      ? rail
                        ? '@max-[21.5rem]:hidden pointer-coarse:@max-[24rem]:hidden'
                        : '@max-[24rem]:hidden'
                      : null,
                  )}
                  title={help.open}
                >
                  <span aria-hidden className="text-base font-bold">
                    ?
                  </span>
                  <span className="sr-only">{help.open}</span>
                </Button>
              }
            >
              <MarksAndShortcuts />
            </Bubble>
            <Menu
              side="top"
              className={MENU_FITS}
              trigger={
                <Button type="button" variant="ghost" size="sm" className={round} title={text.more}>
                  <Ellipsis aria-hidden />
                  <span className="sr-only">{text.more}</span>
                </Button>
              }
              onCloseAutoFocus={(event) => {
                if (!toField.current) return;
                toField.current = false;
                event.preventDefault();
                focus();
              }}
            >
              <MenuItem
                disabled={draft.under !== null}
                onSelect={() => {
                  fromMenu(indent);
                }}
              >
                {text.indent}
              </MenuItem>
              <MenuItem
                disabled={draft.under === null}
                onSelect={() => {
                  fromMenu(outdent);
                }}
              >
                {text.outdent}
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  fromMenu(() => {
                    insert('#', 1);
                  });
                }}
              >
                {text.tag}
              </MenuItem>
              <MenuItem
                onSelect={() => {
                  fromMenu(() => {
                    insert('[[]]', 2);
                  });
                }}
              >
                {text.link}
              </MenuItem>
              <MenuSeparator />
              <MenuItem disabled={!history.canUndo} onSelect={history.undo}>
                {text.undo}
              </MenuItem>
              <MenuItem disabled={!history.canRedo} onSelect={history.redo}>
                {text.redo}
              </MenuItem>
              {/* En el teléfono con el botón verde no cabe la burbuja de ayuda, así que la guía también se abre desde aquí */}
              {whatsapp ? (
                <>
                  <MenuSeparator />
                  <MenuItem asChild>
                    <Link to={guideHref()} target="_blank" rel="noopener">
                      {help.guideItem}
                      <span className="sr-only">, {help.newTab}</span>
                    </Link>
                  </MenuItem>
                </>
              ) : null}
            </Menu>
          </div>
        </div>
      </div>
    </form>
  );
}

/** Las marcas y los atajos, uno junto al otro. Sin teclado los atajos no se enseñan */
function MarksAndShortcuts() {
  return (
    <>
      <div className="grid gap-4 [@media(hover:hover)_and_(pointer:fine)]:sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-heading">{help.marksTitle}</h3>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 text-sm">
            {t.outlines.editor.marks.map((row) => (
              <div key={row.mark} className="contents">
                <dt className="font-mono font-semibold text-primary-ink">{row.mark}</dt>
                <dd className="text-fg">{row.what}</dd>
              </div>
            ))}
          </dl>
        </section>
        <ShortcutList className="gap-2">
          <h3 className="text-sm font-semibold text-heading">{help.shortcutsTitle}</h3>
        </ShortcutList>
      </div>
      {/* En otra pestaña, para no perder el video ni la nota a medias */}
      <Link
        to={guideHref()}
        target="_blank"
        rel="noopener"
        className="inline-flex min-h-touch items-center self-start text-sm font-semibold text-primary-ink underline underline-offset-4 lg:min-h-8 pointer-coarse:min-h-touch"
      >
        {help.guide}
        <span className="sr-only">, {help.newTab}</span>
      </Link>
    </>
  );
}
