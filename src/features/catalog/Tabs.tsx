// Pestañas accesibles (patrón de WAI-ARIA con activación automática). Roles tablist, tab y tabpanel, una sola pestaña
// en el orden del tabulador y flechas, Inicio y Fin para moverse. Es genérico, así que agregar una pestaña es agregar
// un elemento al arreglo, como la de Instructor cuando exista su lectura pública
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/ui/cn';

export interface TabItem<Id extends string> {
  id: Id;
  label: string;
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
  const activeIndex = Math.max(
    tabs.findIndex((tab) => tab.id === active),
    0,
  );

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
        role="tablist"
        aria-label={label}
        className={cn(
          '-mx-5 flex gap-1 overflow-x-auto border-b border-line px-5 lg:mx-0 lg:px-0',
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
