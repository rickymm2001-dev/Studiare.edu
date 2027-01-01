// El buscador de la barra del título. Lleva a cualquier sección del menú de la persona, y con lo escrito también busca en
// sus tarjetas. Es una lista con el patrón de combobox, el foco se queda en el campo y las flechas mueven la opción. Se
// baja al abrirlo. Solo salen las páginas con su bandera prendida
import {
  ClipboardList,
  Layers,
  NotebookPen,
  Receipt,
  Search,
  ShoppingCart,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Dialog } from 'radix-ui';
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { contentLaneText } from '@/i18n/lanes/content';
import { examPaths } from '@/i18n/lanes/examPaths';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { supportLaneText } from '@/i18n/lanes/support';
import { cn } from '@/ui/cn';
import { useReturnFocus } from '@/ui/hooks/use-return-focus';
import type { RoleNav } from '../navigation';
import { screenPath } from '../screens';

const text = shellNavText.search;

interface Entry {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Otras palabras con las que también se encuentra. No se muestran */
  also?: string;
  group?: keyof typeof text.groups;
}

/** Sin acentos ni mayúsculas, para que «calificacion» encuentre Calificación */
const plain = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

const { admin, instructor } = panelsNav.paths;
const PANELS: readonly string[] = [admin, instructor];

/** Las páginas a las que puede ir esta persona, sin repetir. De sus paneles, también los apartados y las pestañas */
function entriesOf(nav: RoleNav, panels: readonly Entry[]): Entry[] {
  const extra: Entry[] = [
    { path: screenPath('decks'), label: text.decks, icon: Layers },
    { path: screenPath('explore'), label: text.cardSearch, icon: Search },
    { path: screenPath('outlines'), label: text.outlines, icon: NotebookPen },
    ...(isFeatureEnabled('partialExam')
      ? [{ path: examPaths.index, label: text.exam, icon: ClipboardList }]
      : []),
    ...(isFeatureEnabled('courseArea')
      ? [{ path: shellNavText.paths.purchases, label: text.purchases, icon: Receipt }]
      : []),
    ...(isFeatureEnabled('courseCart')
      ? [{ path: shellNavText.paths.cart, label: text.cart, icon: ShoppingCart }]
      : []),
  ];
  const menu = [...nav.main, ...nav.pinned, ...nav.groups.flatMap((group) => group.items)];
  const all: Entry[] = [
    ...menu.map((entry): Entry => ({
      ...entry,
      group: 'menu',
      // El grupo de estudio y la sesión en vivo viven dentro de Mis cursos. Se muestra ese nombre, que no los promete
      ...(entry.path === contentLaneText.paths.myCourses && isFeatureEnabled('courseSupport')
        ? { also: supportLaneText.mine.searchWords }
        : {}),
    })),
    ...extra.map((entry): Entry => ({ ...entry, group: 'shortcuts' })),
    ...panels.map((entry): Entry => ({ ...entry, group: 'panels' })),
  ];
  return all.filter(
    (entry, index) => all.findIndex((other) => other.path === entry.path) === index,
  );
}

/** Los apartados de los paneles de esta persona. Bajan aparte, y a un alumno no le bajan */
function usePanelEntries(nav: RoleNav): readonly Entry[] {
  const [entries, setEntries] = useState<readonly Entry[]>([]);
  const paths = nav.groups
    .flatMap((group) => group.items)
    .map((item) => item.path)
    .filter((path) => PANELS.includes(path))
    .join(' ');
  useEffect(() => {
    if (paths === '') return;
    let here = true;
    import('@/features/admin/panelSearch').then(
      ({ panelEntries }) => {
        if (here) setEntries(paths.split(' ').flatMap(panelEntries));
      },
      () => {
        // Sin red no bajan. El buscador sigue con las demás páginas
      },
    );
    return () => {
      here = false;
    };
  }, [paths]);
  return entries;
}

export function SearchPalette({ nav, onClose }: { nav: RoleNav; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  // Se navega cuando la ventana ya se cerró, para que el foco pase al título de la pantalla nueva y no al botón
  const target = useRef<string | null>(null);
  const returnFocus = useReturnFocus();
  const navigate = useNavigate();
  const id = useId();
  const typed = query.trim();
  const words = plain(query).split(/\s+/).filter(Boolean);
  const panels = usePanelEntries(nav);
  const all = entriesOf(nav, panels);
  const has = (value: string) => {
    const where = plain(value);
    return words.every((word) => where.includes(word));
  };
  // Primero lo que se llama así, y después lo que solo trata de eso
  const named = all.filter((entry) => has(entry.label));
  const found = [
    ...named,
    ...all.filter((entry) => !named.includes(entry) && has(`${entry.label} ${entry.also ?? ''}`)),
  ];
  // Cada grupo va junto, desde su mejor resultado, para que su título salga una sola vez
  const order = found.map((entry) => entry.group);
  const options: Entry[] = found.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  if (typed) {
    options.push({
      path: `${screenPath('explore')}?q=${encodeURIComponent(typed)}`,
      label: text.cards(typed),
      icon: Search,
    });
  }
  const current = Math.min(active, options.length - 1);
  const optionId = (index: number) => `${id}-${String(index)}`;

  const go = (entry: Entry | undefined) => {
    if (!entry) return;
    target.current = entry.path;
    onClose();
    void navigate(entry.path);
  };
  const move = (next: number) => {
    const index = (next + options.length) % options.length;
    setActive(index);
    const option = document.getElementById(optionId(index));
    // jsdom no lo trae
    if (option && 'scrollIntoView' in option) option.scrollIntoView({ block: 'nearest' });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: current + 1, ArrowUp: current - 1 }[event.key];
    if (step !== undefined) {
      event.preventDefault();
      move(step);
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      go(options[current]);
    }
  };

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="animate-veil fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            returnFocus.onOpenAutoFocus();
            event.preventDefault();
            input.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            returnFocus.onCloseAutoFocus(event, target.current !== null);
          }}
          className="animate-menu fixed top-[12dvh] left-1/2 z-50 flex max-h-[70dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-line bg-surface text-fg shadow-raised outline-none"
        >
          <Dialog.Title className="sr-only">{text.title}</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-line pr-2 pl-4 focus-within:border-indicator">
            <Search aria-hidden className="size-5 shrink-0 text-fg-muted" />
            <input
              ref={input}
              type="text"
              role="combobox"
              aria-label={text.title}
              aria-expanded
              aria-controls={id}
              aria-autocomplete="list"
              aria-activedescendant={options.length > 0 ? optionId(current) : undefined}
              autoComplete="off"
              spellCheck={false}
              placeholder={text.placeholder}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              className="min-h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-fg-muted"
            />
            <Dialog.Close
              aria-label={text.close}
              className="press grid size-touch shrink-0 place-items-center rounded-full text-fg-muted hover:bg-muted hover:text-fg"
            >
              <X aria-hidden className="size-5" />
            </Dialog.Close>
          </div>
          <ul
            id={id}
            role="listbox"
            aria-label={text.title}
            className="m-0 flex min-h-0 list-none flex-col gap-0.5 overflow-y-auto overscroll-contain p-2"
          >
            {options.map((entry, index) => (
              <Fragment key={entry.path}>
                {entry.group && entry.group !== options[index - 1]?.group ? (
                  <li
                    role="presentation"
                    className="px-3 pt-2 pb-1 text-xs font-semibold text-fg-muted not-first:mt-1"
                  >
                    {text.groups[entry.group]}
                  </li>
                ) : null}
                {/* El teclado lo lleva el campo. Aquí solo el puntero */}
                <li
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === current}
                  onPointerMove={() => {
                    setActive(index);
                  }}
                  onClick={() => {
                    go(entry);
                  }}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm font-medium',
                    index === current && 'bg-primary-soft font-semibold text-primary-ink',
                  )}
                >
                  <entry.icon aria-hidden strokeWidth={2} className="size-5 shrink-0" />
                  <span className="min-w-0 truncate">{entry.label}</span>
                </li>
              </Fragment>
            ))}
          </ul>
          <p role="status" className="sr-only">
            {text.count(options.length)}
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
