// Una lista que se acomoda. Cada renglón lleva un asa para arrastrarlo, que también responde a las flechas del teclado, y dos
// botones para subir o bajar un lugar. Al soltar, el orden nuevo se ve de inmediato y se guarda. Si no se pudo guardar regresa
// como estaba. El foco se queda en lo que se usó, aunque el renglón haya cambiado de lugar
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { movedTo, text } from '../instructorState';
import { dropIndex, shiftOf, type Slot } from './reorder';

const copy = text.subject;

type Part = 'up' | 'down' | 'handle';

interface Drag {
  from: number;
  to: number;
  startY: number;
  /** Dónde estaba la lista al empezar. Si la página se recorre, la diferencia se suma */
  listTop: number;
  slots: readonly Slot[];
  rows: readonly HTMLElement[];
  moving: boolean;
}

/** Lo que pone cada renglón para acomodarse. Los dos van vacíos si la lista no se está ordenando */
export interface OrderControls {
  handle: ReactNode;
  arrows: ReactNode;
}

/** Cerca de la orilla de la pantalla la página se recorre sola */
const EDGE_PX = 72;
const EDGE_STEP_PX = 10;
/** Menos que esto es un toque y no un arrastre */
const SLOP_PX = 4;

export function ReorderList<T extends { id: string; title: string }>({
  items,
  label,
  mark,
  active,
  busy,
  className,
  itemClassName,
  onReorder,
  children,
}: {
  items: readonly T[];
  /** El nombre de la lista para el lector de pantalla */
  label: string;
  /** El atributo con el que se encuentra un renglón desde fuera, con su id */
  mark: 'data-lesson' | 'data-unit';
  /** Se está ordenando. Sin esto es una lista normal */
  active: boolean;
  busy: boolean;
  className?: string;
  itemClassName?: string;
  /** Guarda el orden. said es lo que se anuncia. true si quedó guardado */
  onReorder: (ids: string[], said: string) => Promise<boolean>;
  children: (item: T, controls: OrderControls) => ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const drag = useRef<Drag | null>(null);
  // El orden que se acaba de pedir, sobre el que había. Vale hasta que llega otro del servidor
  const [asked, setAsked] = useState<{ over: string; ids: readonly string[] } | null>(null);
  const given = items.map((item) => item.id).join(' ');
  const shown =
    asked?.over === given
      ? asked.ids.flatMap((id) => items.find((item) => item.id === id) ?? [])
      : items;

  // Mover un renglón en la página le quita el foco a lo que tenía adentro. Se le regresa, y si ese botón se apagó por llegar a
  // la orilla de la lista, al otro
  const focusNext = useRef<{ id: string; part: Part } | null>(null);
  useLayoutEffect(() => {
    const next = focusNext.current;
    const row =
      next &&
      list.current?.querySelector<HTMLElement>(`:scope > [${mark}="${CSS.escape(next.id)}"]`);
    if (!next || !row) return;
    focusNext.current = null;
    // Una unidad lleva adentro la lista de sus clases, con sus propias flechas. Solo cuentan las de esta lista
    const own = (part: Part) =>
      [...row.querySelectorAll<HTMLButtonElement>(`[data-order="${part}"]`)].find(
        (button) => button.closest('ul') === list.current && !button.disabled,
      );
    (own(next.part) ?? own('down') ?? own('up'))?.focus();
  });

  const move = (from: number, to: number, part: Part) => {
    if (busy) return;
    const ids = movedTo(
      shown.map((item) => item.id),
      from,
      to,
    );
    const item = shown[from];
    if (!ids || !item) return;
    focusNext.current = { id: item.id, part };
    setAsked({ over: given, ids });
    void onReorder(ids, copy.placed(item.title, to + 1, ids.length)).then((good) => {
      if (good) return;
      focusNext.current = { id: item.id, part };
      setAsked(null);
    });
  };

  const settle = () => {
    const now = drag.current;
    drag.current = null;
    if (!now) return null;
    for (const row of now.rows) {
      row.style.transform = '';
      delete row.dataset.drag;
    }
    return now;
  };
  const start = (event: PointerEvent<HTMLButtonElement>, from: number) => {
    const root = list.current;
    if (!root || busy || event.button !== 0) return;
    const rows = [...root.children].filter((row) => row instanceof HTMLElement);
    drag.current = {
      from,
      to: from,
      startY: event.clientY,
      listTop: root.getBoundingClientRect().top,
      slots: rows.map((row) => ({ top: row.offsetTop, height: row.offsetHeight })),
      rows,
      moving: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const follow = (event: PointerEvent<HTMLButtonElement>) => {
    const now = drag.current;
    const root = list.current;
    if (!now || !root) return;
    const by = event.clientY - now.startY + (now.listTop - root.getBoundingClientRect().top);
    if (!now.moving && Math.abs(by) < SLOP_PX) return;
    now.moving = true;
    if (event.clientY > window.innerHeight - EDGE_PX) window.scrollBy(0, EDGE_STEP_PX);
    else if (event.clientY < EDGE_PX) window.scrollBy(0, -EDGE_STEP_PX);
    now.to = dropIndex(now.slots, now.from, by);
    now.rows.forEach((row, index) => {
      const shift = index === now.from ? by : shiftOf(now.slots, now.from, now.to, index);
      row.dataset.drag = index === now.from ? 'held' : 'aside';
      row.style.transform = shift === 0 ? '' : `translateY(${String(shift)}px)`;
    });
  };

  return (
    <ul ref={list} aria-label={label} className={cn('relative m-0 list-none p-0', className)}>
      {shown.map((item, index) => (
        <li
          key={item.id}
          {...{ [mark]: item.id }}
          className={cn(
            'data-[drag=held]:relative data-[drag=held]:z-10 data-[drag=held]:shadow-raised data-[drag=aside]:transition-transform data-[drag=aside]:duration-(--enarm-t-base) data-[drag=aside]:ease-(--enarm-ease)',
            itemClassName,
          )}
        >
          {children(
            item,
            active
              ? {
                  handle: (
                    // En el teléfono se acomoda con las flechas, porque arrastrar pelea con recorrer la página
                    <button
                      type="button"
                      data-order="handle"
                      aria-label={copy.handleFor(item.title)}
                      aria-disabled={busy || undefined}
                      onPointerDown={(event) => {
                        start(event, index);
                      }}
                      onPointerMove={follow}
                      onPointerUp={() => {
                        const done = settle();
                        if (done?.moving) move(done.from, done.to, 'handle');
                      }}
                      onPointerCancel={settle}
                      onKeyDown={(event) => {
                        const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
                        if (by === 0) return;
                        event.preventDefault();
                        move(index, index + by, 'handle');
                      }}
                      className="relative z-1 grid h-9 w-7 shrink-0 cursor-grab touch-none place-items-center rounded-sm text-fg-muted hover:bg-primary-soft hover:text-fg active:cursor-grabbing max-sm:hidden pointer-coarse:size-touch"
                    >
                      <GripVertical aria-hidden className="size-4" />
                    </button>
                  ),
                  arrows: (
                    <span className="relative z-1 flex shrink-0">
                      <ArrowButton
                        part="up"
                        label={text.moveUp(item.title)}
                        disabled={index === 0}
                        busy={busy}
                        onClick={() => {
                          move(index, index - 1, 'up');
                        }}
                      />
                      <ArrowButton
                        part="down"
                        label={text.moveDown(item.title)}
                        disabled={index === shown.length - 1}
                        busy={busy}
                        onClick={() => {
                          move(index, index + 1, 'down');
                        }}
                      />
                    </span>
                  ),
                }
              : { handle: null, arrows: null },
          )}
        </li>
      ))}
    </ul>
  );
}

/** Mientras se guarda no se apaga, porque apagado perdería el foco y quien usa teclado volvería al inicio */
function ArrowButton({
  part,
  label,
  disabled,
  busy,
  onClick,
}: {
  part: 'up' | 'down';
  label: string;
  disabled: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  const Icon = part === 'up' ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      data-order={part}
      aria-label={label}
      disabled={disabled}
      aria-disabled={busy || undefined}
      onClick={onClick}
      className="press grid size-9 cursor-pointer place-items-center rounded-full text-fg-muted hover:bg-primary-soft hover:text-fg disabled:pointer-events-none disabled:opacity-35 max-sm:size-touch pointer-coarse:size-touch"
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}
