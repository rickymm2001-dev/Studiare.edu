// Pestañas accesibles (patrón de WAI-ARIA con activación automática). Roles tablist, tab y tabpanel, una sola pestaña
// en el orden del tabulador y flechas, Inicio y Fin para moverse. Es genérico, así que agregar una pestaña es agregar
// un elemento al arreglo, como la de Instructor cuando exista su lectura pública
//
// Cuando las pestañas no caben, la barra se recorre de lado. La pestaña elegida se trae entera a la vista al cambiar,
// respetando el margen que pida la barra (su scroll-padding, como la clase en el teléfono en lesson.css), y la barra
// dice en data-overflow hacia qué lado quedan más ('start', 'end' o 'both'), por si quien la usa pinta una pista
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { overflowOf, revealDelta } from './tabsScroll';

export interface TabItem<Id extends string> {
  id: Id;
  label: string;
  /** Algo breve junto al nombre, como cuántas dudas faltan por mandar. Solo se ve. El panel lo tiene que decir con palabras */
  badge?: string | undefined;
  /** Solo se pinta cuando la pestaña está activa, así lo pesado no se pide antes */
  panel: ReactNode;
}

/** Clases opcionales para usar las pestañas en otro lugar, como el panel de la clase. Por omisión no cambia nada */
export interface TabsClassNames {
  root?: string;
  list?: string;
  panel?: string;
}

export function Tabs<Id extends string>({
  label,
  idPrefix,
  tabs,
  active,
  onChange,
  classNames,
}: {
  label: string;
  idPrefix: string;
  tabs: readonly TabItem<Id>[];
  active: Id;
  onChange: (id: Id) => void;
  classNames?: TabsClassNames;
}) {
  const refs = useRef(new Map<Id, HTMLButtonElement>());
  const listRef = useRef<HTMLDivElement | null>(null);
  const activeIndex = Math.max(
    tabs.findIndex((tab) => tab.id === active),
    0,
  );
  const shownId = tabs[activeIndex]?.id;
  const lastIndex = tabs.length - 1;
  // Cambia solo cuando entran o salen pestañas, como al girar la pantalla en la clase
  const tabIds = tabs.map((tab) => tab.id).join(' ');

  // La pestaña elegida queda entera a la vista, fuera del margen que pida la barra (su scroll-padding). La primera y
  // la última llevan la barra hasta su orilla, con su relleno a la vista. Solo recorre la barra de lado, nunca la
  // página. Si todas caben no hace nada
  useEffect(() => {
    const list = listRef.current;
    const tab = shownId === undefined ? undefined : refs.current.get(shownId);
    if (!list || !tab) return;
    const max = list.scrollWidth - list.clientWidth;
    if (max <= 0) return;
    if (activeIndex === 0 || activeIndex === lastIndex) {
      list.scrollLeft = activeIndex === 0 ? 0 : max;
      return;
    }
    const style = getComputedStyle(list);
    const delta = revealDelta(list.getBoundingClientRect(), tab.getBoundingClientRect(), {
      start: parseFloat(style.scrollPaddingLeft) || 0,
      end: parseFloat(style.scrollPaddingRight) || 0,
    });
    if (delta !== 0) list.scrollLeft += delta;
  }, [shownId, activeIndex, lastIndex, tabIds]);

  // Hacia qué lado quedan pestañas fuera de la vista. Se escribe en la barra sin pasar por el estado de React, al
  // recorrerla y cuando cambia su ancho o el de una pestaña, por ejemplo al cargar la fuente
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const update = () => {
      const overflow = overflowOf(list);
      if (overflow) list.setAttribute('data-overflow', overflow);
      else list.removeAttribute('data-overflow');
    };
    update();
    list.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    if (observer) {
      observer.observe(list);
      for (const child of list.children) observer.observe(child);
    }
    return () => {
      list.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [tabIds]);

  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1;
    const target =
      event.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : event.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (target === null) return;
    event.preventDefault();
    const next = tabs[target];
    if (!next) return;
    onChange(next.id);
    refs.current.get(next.id)?.focus();
  };

  return (
    <div className={cn('flex flex-col gap-6', classNames?.root)}>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        className={cn(
          '-mx-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line px-5 lg:mx-0 lg:px-0',
          classNames?.list,
        )}
      >
        {tabs.map((tab, index) => {
          const selected = index === activeIndex;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                if (node) refs.current.set(tab.id, node);
                else refs.current.delete(tab.id);
              }}
              type="button"
              role="tab"
              id={`${idPrefix}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`${idPrefix}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                onChange(tab.id);
              }}
              onKeyDown={(event) => {
                move(event, index);
              }}
              className={cn(
                '-mb-px inline-flex min-h-11 shrink-0 items-center border-b-[3px] px-4 text-base font-bold whitespace-nowrap transition-colors',
                selected
                  ? 'border-primary-ink text-heading'
                  : 'border-transparent text-fg-muted hover:text-fg',
              )}
            >
              {tab.label}
              {tab.badge ? (
                <span
                  aria-hidden
                  className="ml-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary-soft px-1.5 text-sm font-semibold text-heading tabular-nums"
                >
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${idPrefix}-panel-${tab.id}`}
          aria-labelledby={`${idPrefix}-tab-${tab.id}`}
          hidden={index !== activeIndex}
          tabIndex={0}
          className={cn('flex flex-col gap-6 outline-offset-4', classNames?.panel)}
        >
          {index === activeIndex ? tab.panel : null}
        </div>
      ))}
    </div>
  );
}
