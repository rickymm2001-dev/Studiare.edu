// Las pestañas de un apartado de los paneles. Cada una muestra una pantalla que antes era un apartado, y cuál está abierta
// vive en la dirección (?tab=), así que se puede guardar y atrás regresa a la anterior. Las que hay, su orden y sus banderas
// salen de panelMap.ts. Aquí solo llega qué pantalla abre cada una. Las flechas mueven el foco y Enter abre, porque cada
// pantalla lee sus datos al abrirse
import { Suspense, use, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { cn } from '@/ui/cn';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { Tabs } from '@/ui/components/tabs';
import { LoadingState } from '@/ui/states/states';
import { PanelPlaceContext, TabControlsContext, type PanelPlaceValue } from './panelPlace';
import { activeTab, lineKeyOf, SECTION_CARD, searchOfTab, type PanelTab } from './panelSections';

type Screens = Readonly<Record<string, ComponentType>>;

interface SectionTabsProps {
  screens: Screens;
  /** Cuántas cosas esperan en una pestaña. En cero o sin dato no sale */
  counts?: Readonly<Record<string, number>>;
  /** Lo que una pestaña guarda en la dirección y a las demás no les dice nada. Se quita al cambiar de pestaña */
  ownParams?: readonly string[];
}

export function SectionTabs(props: SectionTabsProps) {
  const place = use(PanelPlaceContext);
  return place ? <PlaceTabs place={place} {...props} /> : null;
}

function PlaceTabs({
  place,
  screens,
  counts = {},
  ownParams = [],
}: SectionTabsProps & { place: PanelPlaceValue }) {
  const { section, visit, hidden, keepVisited, lines } = place;
  const { search } = useLocation();
  const navigate = useNavigate();
  const tabs = section.tabs ?? [];
  const [shown, setShown] = useState(() => activeTab(section, search)?.id ?? '');
  const [seen, setSeen] = useState('');
  const [visits, setVisits] = useState<Readonly<Record<string, number>>>({});
  const [controls, setControls] = useState<HTMLElement | null>(null);
  // Escondido se queda en la que estaba, porque la dirección es de otro apartado
  const id = hidden ? shown : (activeTab(section, search)?.id ?? '');
  if (id !== shown) setShown(id);
  // Regresar a la pestaña, o al apartado con ella abierta, cuenta como otra visita
  const opening = `${String(visit)} ${id}`;
  if (!hidden && opening !== seen) {
    setSeen(opening);
    setVisits((before) => ({ ...before, [id]: (before[id] ?? 0) + 1 }));
  }
  // Cómo va la pestaña abierta, o su pista mientras no se sabe. Va a un lado de las pestañas, y en el teléfono debajo. Una
  // que no lo dice deja ese lugar para sus filtros
  const open = tabs.find((tab) => tab.id === id);
  const line = open ? lines[lineKeyOf(open)] : null;
  const said = line?.status ?? open?.hint;
  return (
    <Tabs
      label={panelFrameText.tabs(section.title)}
      manual
      keepVisited={keepVisited}
      value={id}
      aside={
        open?.quiet ? (
          <div
            ref={setControls}
            className="flex flex-wrap items-center gap-2 empty:hidden lg:justify-end"
          />
        ) : said ? (
          <p
            className={cn(
              'm-0 text-sm',
              line?.alert ? 'font-semibold text-warning' : 'text-fg-muted',
            )}
          >
            {said}
          </p>
        ) : null
      }
      onChange={(next) => {
        const kept = new URLSearchParams(search);
        for (const param of ownParams) kept.delete(param);
        void navigate({ search: searchOfTab(section, next, kept.toString()) });
      }}
      tabs={tabs.map((tab) => {
        const Screen = screens[tab.id];
        const count = counts[tab.id];
        return {
          id: tab.id,
          label: tab.label,
          phoneOmits: tab.phoneOmits,
          ...(count ? { count } : {}),
          panel: Screen ? (
            <TabBody
              tab={tab}
              visit={visits[tab.id] ?? 0}
              controls={tab.id === id && tab.quiet ? controls : null}
            >
              <Screen />
            </TabBody>
          ) : null,
        };
      })}
    />
  );
}

function TabBody({
  tab,
  visit,
  controls,
  children,
}: {
  tab: PanelTab;
  visit: number;
  controls: HTMLElement | null;
  children: ReactNode;
}) {
  const nesting = useMemo(() => ({ title: tab.title, visit, page: true }), [tab.title, visit]);
  return (
    <div data-panel-tab={tab.id} className={tab.bare ? 'flex flex-col gap-5' : SECTION_CARD}>
      <CardNestingContext value={nesting}>
        <TabControlsContext value={controls}>
          <Suspense fallback={<LoadingState />}>{children}</Suspense>
        </TabControlsContext>
      </CardNestingContext>
    </div>
  );
}
