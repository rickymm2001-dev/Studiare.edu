// Los apuntes de la clase por minuto (D3). Las notas van en el orden del video, la que va sonando se resalta, y abajo queda
// fijo el campo para escribir la siguiente. Es el mismo apunte del esquema visto de otra forma, así que aquí se cambia una
// nota a la vez y el orden del apunte no se mueve
//
// En computadora la lista acompaña al video, salvo que el alumno la haya movido en los últimos segundos o esté editando. En
// el teléfono no, porque quien se mueve es la página entera
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { newId } from '@/data/ids';
import { normalizeMoment, withMoment, type LessonMoment } from '@/engines/lessonMoments';
import {
  activeEntryId,
  appendNote,
  appendUnder,
  cardGap,
  convertNote,
  editLine,
  findLine,
  lessonTimeline,
  momentsAfterUndo,
  momentsOfBranch,
  momentsWithoutBranch,
  putNoteBack,
  removeNote,
  withoutHalfMark,
  type NotesAt,
  type TimelineEntry,
} from '@/engines/lessonTimeline';
import { countNodes, OUTLINE_LIMITS } from '@/engines/outlineLimits';
import type { LineCardKind } from '@/engines/outlineLine';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { cn } from '@/ui/cn';
import { dismissToast, showToast } from '@/ui/components/toastStore';
import { useLessonClock } from '../video/useLessonClock';
import { cleanDoubtText, type AddDoubtResult } from './doubts';
import { NoteComposer, type NewNote, type NoteComposerHandle } from './NoteComposer';
import type { NoteDraftMemory } from './noteDraftMemory';
import { focusNoteEdit, focusNoteMenu, noteElement } from './noteFocus';
import { NoteItem, type NoteEditing } from './NoteItem';
import { notePreview } from './notePreview';
import { bringNoteIntoView } from './noteScroll';
import { useLessonMinute } from './useLessonMinute';

const text = lessonStudyPanelText.timeline;

/** Cuántos cambios se pueden deshacer. Cada uno guarda el apunte entero, que comparte casi todo con el anterior */
const UNDO_LIMIT = 50;
/** Tras mover la lista con la mano, cuánto se espera antes de volver a seguir al video */
const HANDS_OFF_MS = 4000;

interface History {
  past: readonly NotesAt[];
  future: readonly NotesAt[];
}

const NO_HISTORY: History = { past: [], future: [] };

export function LessonTimeline({
  nodes,
  moments,
  read,
  commit,
  doubtTexts,
  onDoubt,
  doubtHint,
  memory,
  rail,
  shortcuts,
  whatsapp,
}: NotesAt & {
  /** Lo último escrito, para cambiar sobre eso y no sobre lo que se pintó */
  read: () => NotesAt;
  commit: (next: NotesAt) => void;
  /** Los textos de las dudas de esta clase */
  doubtTexts: ReadonlySet<string>;
  onDoubt: (text: string, at: LessonMoment | null) => AddDoubtResult;
  doubtHint: string;
  memory: NoteDraftMemory;
  rail: boolean;
  shortcuts: boolean;
  whatsapp: ReactNode;
}) {
  const clock = useLessonClock();
  const root = useRef<HTMLDivElement | null>(null);
  const foot = useRef<HTMLDivElement | null>(null);
  const composer = useRef<NoteComposerHandle | null>(null);
  const lastHands = useRef(0);
  const toasts = useRef<number[]>([]);
  // A dónde va el foco cuando se cierra el menú de una nota. Sin nada aquí regresa a sus tres puntos
  const afterMenu = useRef<(() => void) | null>(null);
  const [history, setHistory] = useState(NO_HISTORY);
  const [editing, setEditing] = useState<(NoteEditing & { id: string }) | null>(null);
  // La nota que se acaba de agregar o de regresar, para traerla a la vista
  const [fresh, setFresh] = useState<{ id: string; isNew: boolean } | null>(null);

  const entries = useMemo(() => lessonTimeline(nodes, moments), [nodes, moments]);
  const activeId = useLessonMinute((now) =>
    activeEntryId(entries, now === null ? null : normalizeMoment(now)),
  );

  const bring = (id: string) => {
    const note = noteElement(root.current, id);
    if (!note) return;
    bringNoteIntoView(note, {
      head:
        root.current?.closest('.lesson-notes')?.querySelector<HTMLElement>('[data-notes-head]') ??
        null,
      foot: foot.current,
    });
  };

  const seek = (at: LessonMoment) => {
    clock.seek(at);
  };

  const showFresh = useEffectEvent(bring);
  useEffect(() => {
    if (fresh) showFresh(fresh.id);
  }, [fresh]);

  const follow = useEffectEvent((id: string) => {
    if (!rail || editing !== null || Date.now() - lastHands.current < HANDS_OFF_MS) return;
    bring(id);
  });
  useEffect(() => {
    if (activeId !== null) follow(activeId);
  }, [activeId]);

  useEffect(() => {
    const mark = () => {
      lastHands.current = Date.now();
    };
    window.addEventListener('wheel', mark, { passive: true });
    window.addEventListener('touchmove', mark, { passive: true });
    return () => {
      window.removeEventListener('wheel', mark);
      window.removeEventListener('touchmove', mark);
    };
  }, []);

  // Deshacer desde el aviso solo sirve con la lista a la vista
  useEffect(() => {
    const shown = toasts.current;
    return () => {
      for (const id of shown) dismissToast(id);
    };
  }, []);

  const apply = (next: NotesAt) => {
    const before = read();
    setHistory(({ past }) => ({ past: [...past, before].slice(-UNDO_LIMIT), future: [] }));
    commit(next);
  };

  /** Regresa el apunte a como estaba. Lo de ahora queda del otro lado, para poder volver */
  const travel = (from: 'past' | 'future') => {
    const back = history[from].at(-1);
    if (!back) return;
    const current = read();
    const rest = history[from].slice(0, -1);
    setHistory(
      from === 'past'
        ? { past: rest, future: [...history.future, current] }
        : { past: [...history.past, current], future: rest },
    );
    setEditing(null);
    commit({ nodes: back.nodes, moments: momentsAfterUndo(current, back) });
  };

  const add = (note: NewNote): string | null => {
    const current = read();
    if (countNodes(current.nodes) >= OUTLINE_LIMITS.maxNodes) return null;
    const id = newId();
    const line = { id, text: note.text, children: [] };
    const nested = note.under !== null && findLine(current.nodes, note.under) !== null;
    apply({
      nodes:
        nested && note.under
          ? appendUnder(current.nodes, note.under, line)
          : appendNote(current.nodes, line),
      moments: note.at ? withMoment(current.moments, id, note.at) : current.moments,
    });
    setFresh(nested && note.under ? { id: note.under, isNew: false } : { id, isNew: true });
    return id;
  };

  const startEditing = (id: string, value: NoteEditing) => {
    setEditing({ id, ...value });
    afterMenu.current = () => {
      focusNoteEdit(root.current, value.cursor);
    };
  };

  const convert = (entry: TimelineEntry, kind: LineCardKind | 'none') => {
    const current = read();
    const result = convertNote(current.nodes, entry.id, kind, newId);
    if (!result || result.text.length > OUTLINE_LIMITS.maxFieldLength) return;
    // Sin la pregunta o sin la respuesta todavía no es tarjeta. Se abre para escribir lo que falta y se guarda al terminar
    if (result.gap === 'answer' || result.gap === 'question') {
      startEditing(entry.id, result);
      return;
    }
    if (countNodes(result.nodes) > OUTLINE_LIMITS.maxNodes) return;
    apply({ nodes: result.nodes, moments: current.moments });
    if (result.gap === 'below') {
      const under = { id: entry.id, label: notePreview(result.text) };
      afterMenu.current = () => {
        composer.current?.aim(under, lessonStudyPanelText.composer.writeBelow);
      };
    }
  };

  const finishEditing = (entry: TimelineEntry, value: string | null, refocus: boolean) => {
    setEditing(null);
    if (refocus) focusNoteMenu(root.current, entry.id);
    const current = read();
    const before = findLine(current.nodes, entry.id)?.text;
    if (value === null || before === undefined) return;
    let clean = value.trim();
    const gap = cardGap(clean, false);
    if (gap === 'answer' || gap === 'question') {
      // Se eligió un tipo de tarjeta y no se escribió lo que faltaba. La nota se queda como estaba
      if (value === editing?.text) return;
      // Lo demás que se escribió sí se guarda, sin una marca que no da tarjeta
      if (cardGap(before, false) === 'none') clean = withoutHalfMark(clean);
    }
    if (clean === '' || before === clean) return;
    apply({ nodes: editLine(current.nodes, entry.id, clean), moments: current.moments });
  };

  const remove = (entry: TimelineEntry) => {
    const current = read();
    const index = current.nodes.findIndex((node) => node.id === entry.id);
    const note = current.nodes[index];
    if (!note) return;
    const kept = momentsOfBranch(note, current.moments);
    const place = entries.findIndex((one) => one.id === entry.id);
    const neighbor = (entries[place + 1] ?? entries[place - 1])?.id;
    afterMenu.current = () => {
      if (!focusNoteMenu(root.current, neighbor)) composer.current?.focus();
    };
    composer.current?.release(entry.id);
    apply({
      nodes: removeNote(current.nodes, entry.id),
      moments: momentsWithoutBranch(current.moments, note),
    });
    toasts.current.push(
      showToast({
        text: text.removed,
        action: {
          label: text.undo,
          onSelect: () => {
            const latest = read();
            // Pudo regresar antes con Deshacer
            if (findLine(latest.nodes, note.id) !== null) return;
            apply({
              nodes: putNoteBack(latest.nodes, note, index),
              moments: { ...latest.moments, ...kept },
            });
            setFresh({ id: note.id, isNew: false });
          },
        },
      }),
    );
  };

  /** La última nota que ya sonó, o la última que se escribió si el video no dice en qué minuto va */
  const nestTarget = () => {
    const now = clock.now();
    const id =
      activeEntryId(entries, now === null ? null : normalizeMoment(now)) ??
      nodes.findLast((node) => entries.some((entry) => entry.id === node.id))?.id;
    const entry = entries.find((one) => one.id === id);
    return entry ? { id: entry.id, label: notePreview(entry.text) } : null;
  };

  return (
    <div ref={root} className="flex flex-1 flex-col gap-3">
      {entries.length > 0 ? (
        <ol aria-label={text.listLabel} className="m-0 flex list-none flex-col gap-2 p-0">
          {entries.map((entry) => (
            <NoteItem
              key={entry.id}
              entry={entry}
              active={entry.id === activeId}
              doubt={
                doubtTexts.size > 0 &&
                [entry, ...entry.lines].some((line) => doubtTexts.has(cleanDoubtText(line.text)))
              }
              isNew={fresh?.isNew === true && fresh.id === entry.id}
              rail={rail}
              canSeek={clock.available}
              editing={editing?.id === entry.id ? editing : null}
              onSeek={seek}
              onConvert={convert}
              onEdit={(one) => {
                startEditing(one.id, { text: one.text, cursor: one.text.length });
              }}
              onEditDone={finishEditing}
              onRemove={remove}
              onMenuClosed={(event) => {
                const next = afterMenu.current;
                if (!next) return;
                afterMenu.current = null;
                event.preventDefault();
                next();
              }}
            />
          ))}
        </ol>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 px-4 py-8 text-center">
          <p className="font-semibold text-heading">{text.emptyTitle}</p>
          <p className="max-w-[34ch] text-sm text-fg-muted">
            {clock.available ? text.empty : text.emptyNoClock}
          </p>
        </div>
      )}
      <div
        ref={foot}
        className={cn(
          'z-10 mt-auto border-t border-line',
          rail
            ? 'sticky -bottom-3 -mx-4 -mb-3 bg-surface px-4 py-3'
            : // Arriba de la barra de abajo del teléfono. Acostado no cabe fijo y se va con la página
              'sticky bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom))] -mx-5 bg-canvas px-5 py-2.5 lg:bottom-0 short:static',
        )}
      >
        <NoteComposer
          ref={composer}
          memory={memory}
          stillThere={(id) => findLine(nodes, id) !== null}
          rail={rail}
          shortcuts={shortcuts}
          onAdd={add}
          onDoubt={onDoubt}
          nestTarget={nestTarget}
          history={{
            canUndo: history.past.length > 0,
            canRedo: history.future.length > 0,
            undo: () => {
              travel('past');
            },
            redo: () => {
              travel('future');
            },
          }}
          doubtHint={doubtHint}
          whatsapp={whatsapp}
        />
      </div>
    </div>
  );
}
