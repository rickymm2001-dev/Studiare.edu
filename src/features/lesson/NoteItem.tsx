// Una nota de los apuntes por minuto. Arriba su minuto, qué tarjeta da y si es una duda, con el menú de tres puntos a la
// derecha. Abajo el texto como se lee y lo que cuelga de ella. Tocarla lleva el video a su minuto, y con el teclado eso lo
// hace el botón del minuto. Las marcas solo se ven al editarla, que es un campo en el mismo lugar
import { Ellipsis, Layers } from 'lucide-react';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { LessonMoment } from '@/engines/lessonMoments';
import type { TimelineEntry } from '@/engines/lessonTimeline';
import { parseLine } from '@/engines/outline';
import { OUTLINE_LIMITS } from '@/engines/outlineLimits';
import { lineKindOf, type LineCardKind } from '@/engines/outlineLine';
import { t } from '@/i18n/es-MX';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Menu, MenuCheckItem, MenuItem, MenuLabel, MenuSeparator } from '@/ui/components/menu';
import { lineBadge } from '../outlines/lineBadge';
import { MomentButton } from './MomentButton';
import { notePreview } from './notePreview';
import { NoteText } from './NoteText';

const text = lessonStudyPanelText.timeline;
const kinds = t.outlines.editor.lineCard.kinds;
const KINDS: readonly LineCardKind[] = ['forward', 'both', 'cloze', 'multiline'];

/** Lo que se está editando en la nota. El texto puede no ser el guardado, si se le acaba de poner una marca */
export interface NoteEditing {
  text: string;
  cursor: number;
}

/**
 * El texto de la nota con sus marcas. Enter o salir del campo la guarda, Escape la deja como estaba. Recargar, cerrar la
 * página o irse a otra con el teclado no le quitan el foco al campo, así que ahí se guarda por su cuenta
 */
function NoteEdit({
  editing,
  rail,
  onDone,
}: {
  editing: NoteEditing;
  rail: boolean;
  /** Con null no cambia nada. refocus es que el alumno terminó con el teclado y el foco regresa a la nota */
  onDone: (value: string | null, refocus: boolean) => void;
}) {
  const [value, setValue] = useState(editing.text);
  const field = useRef<HTMLTextAreaElement | null>(null);
  // Al quitar el campo de la página algunos navegadores avisan que perdió el foco, y se guardaría dos veces
  const done = useRef(false);
  const finish = (next: string | null, refocus: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(next, refocus);
  };
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${String(element.scrollHeight)}px`;
  }, [value]);
  const leave = useEffectEvent(() => {
    if (value !== editing.text) finish(value, false);
  });
  useEffect(() => {
    const onPageHide = () => {
      leave();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      leave();
    };
  }, []);
  return (
    <textarea
      ref={field}
      data-note-edit=""
      rows={1}
      value={value}
      maxLength={OUTLINE_LIMITS.maxFieldLength}
      aria-label={text.editLabel}
      enterKeyHint="done"
      className={cn(
        'block w-full resize-none rounded-md border border-line-strong bg-surface px-2 py-1 text-fg focus:border-indicator',
        rail
          ? 'text-lg leading-snug pointer-coarse:text-[max(1rem,16px)]'
          : // Con menos de 16 px Safari en iPhone acerca la página al tocar el campo, también con la letra chica de la app
            'text-[max(1rem,16px)] leading-snug',
      )}
      onChange={(event) => {
        setValue(event.target.value.replace(/\s*\n\s*/g, ' '));
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter' && !event.ctrlKey && !event.altKey && !event.metaKey) {
          event.preventDefault();
          finish(value, true);
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          finish(null, true);
        }
      }}
      onBlur={() => {
        finish(value, false);
      }}
    />
  );
}

export function NoteItem({
  entry,
  active,
  doubt,
  isNew,
  rail,
  canSeek,
  editing,
  onSeek,
  onConvert,
  onEdit,
  onEditDone,
  onRemove,
  onMenuClosed,
}: {
  entry: TimelineEntry;
  /** La que va sonando */
  active: boolean;
  doubt: boolean;
  isNew: boolean;
  rail: boolean;
  canSeek: boolean;
  editing: NoteEditing | null;
  onSeek: (at: LessonMoment) => void;
  onConvert: (entry: TimelineEntry, kind: LineCardKind | 'none') => void;
  onEdit: (entry: TimelineEntry) => void;
  onEditDone: (entry: TimelineEntry, value: string | null, refocus: boolean) => void;
  onRemove: (entry: TimelineEntry) => void;
  /** A dónde va el foco cuando se cierra el menú */
  onMenuClosed: (event: Event) => void;
}) {
  const kind = lineKindOf(entry.text);
  const badge = lineBadge(parseLine(entry.text));
  const preview = notePreview(entry.text);
  const { at } = entry;
  const jumps = canSeek && at !== null;
  return (
    <li
      data-note={entry.id}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'flex flex-col gap-1 rounded-[0.875rem] border px-3 py-2.5 transition-colors duration-150',
        // Lo que recibe el foco no queda tapado por el campo de abajo ni por el renglón de las vistas
        rail
          ? '[&_:is(button,textarea)]:scroll-mt-14 [&_:is(button,textarea)]:scroll-mb-36'
          : '[&_:is(button,textarea)]:scroll-mb-56',
        active
          ? 'border-indicator bg-primary-soft'
          : 'border-transparent bg-muted hover:border-line-strong',
        jumps ? 'cursor-pointer' : null,
        isNew ? 'animate-rise' : null,
      )}
      onClick={(event) => {
        if (!jumps) return;
        const target = event.target as HTMLElement;
        // El menú se pinta fuera de la nota, pero en React su clic también pasa por aquí
        if (!event.currentTarget.contains(target)) return;
        if (target.closest('button, a, textarea')) return;
        // Quien está seleccionando texto no quiere moverse de minuto
        if ((window.getSelection()?.toString() ?? '') !== '') return;
        onSeek(at);
      }}
    >
      <div className="flex min-h-7 items-center gap-2">
        {at ? (
          <MomentButton
            moment={at}
            canSeek={canSeek}
            onSeek={onSeek}
            spokenSuffix={preview}
            withIcon
            className={
              canSeek
                ? cn(
                    'shrink-0',
                    // Solo la que va sonando lleva el minuto en su píldora. En las demás es un texto que se toca
                    active
                      ? null
                      : '-ml-2 border-transparent bg-transparent text-fg-muted hover:bg-surface hover:text-primary-ink',
                  )
                : 'shrink-0 font-semibold tabular-nums'
            }
          />
        ) : (
          <span className="shrink-0 text-xs text-fg-muted">{text.noMoment}</span>
        )}
        {badge ? (
          // En gris, para que lo que se toca siga siendo el minuto
          <span className="inline-flex min-w-0 items-center gap-1 text-xs text-fg-muted">
            <Layers aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{badge}</span>
          </span>
        ) : null}
        {doubt ? <Badge variant="warning">{text.doubt}</Badge> : null}
        <Menu
          className="w-60"
          onCloseAutoFocus={onMenuClosed}
          trigger={
            <button
              type="button"
              data-note-menu=""
              aria-label={text.options(preview)}
              className={cn(
                'relative -mr-1.5 ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface hover:text-fg',
                // El dibujo es chico y el área de toque llega a 44 px
                "before:absolute before:-inset-2 before:content-['']",
              )}
            >
              <Ellipsis aria-hidden className="size-4" />
            </button>
          }
        >
          <MenuLabel>{text.cardType}</MenuLabel>
          {KINDS.map((option) => (
            <MenuCheckItem
              key={option}
              checked={kind === option}
              onSelect={() => {
                onConvert(entry, option);
              }}
            >
              {kinds[option]}
            </MenuCheckItem>
          ))}
          {kind === 'none' ? null : (
            <MenuItem
              onSelect={() => {
                onConvert(entry, 'none');
              }}
            >
              {kinds.none}
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuItem
            onSelect={() => {
              onEdit(entry);
            }}
          >
            {text.edit}
          </MenuItem>
          <MenuItem
            danger
            onSelect={() => {
              onRemove(entry);
            }}
          >
            {text.remove}
          </MenuItem>
        </Menu>
      </div>
      {editing ? (
        <NoteEdit
          editing={editing}
          rail={rail}
          onDone={(value, refocus) => {
            onEditDone(entry, value, refocus);
          }}
        />
      ) : entry.text.trim() === '' ? null : (
        <p className="text-lg leading-snug font-medium wrap-anywhere text-fg">
          <NoteText value={entry.text} />
        </p>
      )}
      {entry.lines.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {entry.lines.map((line) => (
            <li
              key={line.id}
              className="text-base leading-snug wrap-anywhere text-fg-muted"
              style={{ paddingInlineStart: `${String(0.75 + (line.depth - 1) * 0.875)}rem` }}
            >
              <NoteText value={line.text} />
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
