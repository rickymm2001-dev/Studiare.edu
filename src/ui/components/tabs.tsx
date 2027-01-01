// Pestañas en píldora con una marca que se desliza hasta la elegida, como en la maqueta de interiores. Son de Radix, con
// flechas, Inicio y Fin, y una sola parada del tabulador. El contenido de una pestaña se monta al abrirla, así lo pesado no
// se pide antes. En el teléfono la barra se recorre de lado si no caben, y la orilla donde hay más se desvanece. Quien la
// usa guarda cuál está abierta, por ejemplo en la dirección
import { Tabs as RadixTabs } from 'radix-ui';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { edgeFade, revealIn, watchEdges } from './scrollEdges';

export interface TabOption<Id extends string> {
  id: Id;
  label: string;
  /** Un pedazo del nombre que en el teléfono no se pinta, para que quepan más. El lector de pantalla lo sigue diciendo */
  phoneOmits?: string | undefined;
  icon?: ReactNode;
  /** Cuántos hay adentro. Se lee junto con el nombre */
  count?: number;
  panel: ReactNode;
}

export function Tabs<Id extends string>({
  label,
  tabs,
  value,
  onChange,
  aside,
  manual = false,
  keepVisited = false,
  className,
  listClassName,
  panelClassName,
}: {
  /** El nombre del grupo para el lector de pantalla */
  label: string;
  tabs: readonly TabOption<Id>[];
  value: Id;
  onChange: (id: Id) => void;
  /** Algo breve sobre la pestaña abierta. Va a la derecha de la barra, y debajo de ella en pantallas angostas */
  aside?: ReactNode;
  /** Las flechas solo mueven el foco y se abre con Enter o Espacio. Para pestañas que tardan en cargar */
  manual?: boolean;
  /** Las que ya se abrieron se quedan puestas y escondidas, para no perder lo que se estaba escribiendo */
  keepVisited?: boolean;
  className?: string;
  listClassName?: string;
  panelClassName?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const [visited, setVisited] = useState<readonly Id[]>([value]);
  if (!visited.includes(value)) setVisited([...visited, value]);
  // Vuelve a medir cuando entran o salen pestañas o cambia un conteo
  const shape = tabs.map((tab) => `${tab.id}:${tab.label}:${String(tab.count ?? '')}`).join('|');

  // La marca se mueve en el DOM y no por el estado, para no pintar dos veces en cada cambio de pestaña
  useLayoutEffect(() => {
    const bar = list.current;
    const pill = mark.current;
    if (!bar || !pill) return;
    const place = () => {
      const tab = bar.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
      if (!tab || tab.offsetWidth === 0) return;
      pill.style.width = `${String(tab.offsetWidth)}px`;
      pill.style.transform = `translateX(${String(tab.offsetLeft)}px)`;
      revealIn(bar, tab);
      // La primera vez aparece en su lugar. Desde la segunda se desliza
      requestAnimationFrame(() => {
        pill.dataset.ready = 'true';
      });
    };
    place();
    const unwatch = watchEdges(bar);
    if (typeof ResizeObserver === 'undefined') return unwatch;
    const observer = new ResizeObserver(place);
    observer.observe(bar);
    for (const tab of bar.querySelectorAll('[role="tab"]')) observer.observe(tab);
    return () => {
      unwatch();
      observer.disconnect();
    };
  }, [value, shape]);

  const bar = (
    <RadixTabs.List
      ref={list}
      aria-label={label}
      className={cn(
        'relative inline-flex max-w-full shrink-0 items-center gap-0.5 self-start overflow-x-auto overflow-y-hidden rounded-full bg-muted p-1 scroll-px-7 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        edgeFade,
        listClassName,
      )}
    >
      <span
        ref={mark}
        aria-hidden
        className="pointer-events-none absolute inset-y-1 left-0 w-0 rounded-full border border-line bg-surface shadow-card dark:bg-primary-soft-hover data-ready:transition-[transform,width] data-ready:duration-(--enarm-t-base) data-ready:ease-(--enarm-ease)"
      />
      {tabs.map((tab) => (
        <RadixTabs.Trigger
          key={tab.id}
          value={tab.id}
          className="press relative inline-flex min-h-10 pointer-coarse:min-h-touch shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 max-sm:px-3 text-sm font-semibold whitespace-nowrap text-fg-muted -outline-offset-2 hover:text-fg data-[state=active]:text-heading [&_svg]:size-4"
        >
          {tab.icon}
          <TabLabel label={tab.label} omits={tab.phoneOmits} />
          {/* El espacio es para que el nombre y el conteo no se lean pegados */}
          {tab.count === undefined ? null : ' '}
          {tab.count === undefined ? null : (
            <span className="font-normal text-fg-muted">{tab.count.toLocaleString('es-MX')}</span>
          )}
        </RadixTabs.Trigger>
      ))}
    </RadixTabs.List>
  );

  return (
    <RadixTabs.Root
      value={value}
      onValueChange={(next) => {
        const tab = tabs.find((item) => item.id === next);
        if (tab) onChange(tab.id);
      }}
      activationMode={manual ? 'manual' : 'automatic'}
      className={cn('flex min-w-0 flex-col gap-4', className)}
    >
      {/* Con null la barra queda igual envuelta, para que no se vuelva a montar cuando llega lo que se dice */}
      {aside === undefined ? (
        bar
      ) : (
        <div className="flex min-w-0 flex-col gap-2 lg:flex-row lg:items-center lg:gap-5">
          {bar}
          {aside === null ? null : <div className="min-w-0 lg:flex-1 lg:text-right">{aside}</div>}
        </div>
      )}
      {tabs.map((tab) => (
        <RadixTabs.Content
          key={tab.id}
          value={tab.id}
          {...(keepVisited && visited.includes(tab.id)
            ? { forceMount: true as const, hidden: tab.id !== value }
            : {})}
          className={cn('min-w-0 outline-offset-4', panelClassName)}
        >
          {tab.panel}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}

function TabLabel({ label, omits }: { label: string; omits: string | undefined }) {
  const at = omits ? label.indexOf(omits) : -1;
  if (omits === undefined || at < 0) return label;
  return (
    <span>
      {label.slice(0, at)}
      <span className="max-sm:sr-only">{omits}</span>
      {label.slice(at + omits.length)}
    </span>
  );
}
