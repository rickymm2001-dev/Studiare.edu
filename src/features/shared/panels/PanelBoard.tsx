// Tablero de paneles. Una sola pantalla con una lista de paneles que se abren en su lugar, uno a la vez, sin pestañas ni
// pantallas aparte. Lo usan Administración y el Panel del instructor. Cada panel se baja la primera vez que se abre y
// después se queda puesto, escondido, para no perder lo que se estaba escribiendo
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { Suspense, useEffect, useId, useMemo, useRef, useState, type ComponentType } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { cn } from '@/ui/cn';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { LoadingState } from '@/ui/states/states';
import { initialBoard, isQuiet, openPanel, panelFromHash } from './boardState';

export interface BoardPanel {
  /** Lo que va en la dirección después de #. No cambia, porque los enlaces viejos apuntan aquí */
  id: string;
  title: string;
  /** Una línea con lo que se hace adentro */
  hint: string;
  icon: LucideIcon;
  /** Cómo va hoy, por ejemplo «2 por resolver». Toma el lugar de la pista en cuanto se sabe */
  status?: string | null;
  /** Lo de hoy espera a alguien, así que se nota */
  alert?: boolean;
  Content: ComponentType;
}

interface Where {
  hash: string;
  key: string;
  search: string;
  state: unknown;
}

export function PanelBoard({
  label,
  panels,
  defaultOpen = null,
}: {
  label: string;
  panels: readonly BoardPanel[];
  /** El panel que se ve abierto al llegar sin ninguno en la dirección */
  defaultOpen?: string | null;
}) {
  const { hash, key, search, state } = useLocation() as Where;
  const navigate = useNavigate();
  const ids = useMemo(() => panels.map((panel) => panel.id), [panels]);
  const [board, setBoard] = useState(() => initialBoard(hash, ids, defaultOpen));
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    const wanted = panelFromHash(hash, ids);
    if (wanted !== undefined) setBoard((current) => openPanel(current, wanted));
  }

  // Al llegar por un enlace o al abrir otro, el panel sube a la vista y su encabezado toma el foco. El cuadro de espera
  // deja pasar antes el foco que el marco de la app le da al título de la pantalla
  const list = useRef<HTMLDivElement>(null);
  const named = panelFromHash(hash, ids);
  const quiet = isQuiet(state);
  useEffect(() => {
    if (!named || quiet) return;
    const frame = requestAnimationFrame(() => {
      const header = list.current?.querySelector<HTMLElement>(`[data-panel-header="${named}"]`);
      if (!header) return;
      header.focus({ preventScroll: true });
      const panel = header.closest('[data-panel]');
      if (panel && typeof panel.scrollIntoView === 'function') {
        panel.scrollIntoView({ block: 'start' });
      }
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [named, key, quiet]);

  return (
    <div ref={list} role="group" aria-label={label} className="flex flex-col gap-3">
      {panels.map((panel) => (
        <PanelRow
          key={panel.id}
          panel={panel}
          open={board.open === panel.id}
          visit={board.visits[panel.id] ?? 0}
          onToggle={() => {
            const next = board.open === panel.id ? '' : `#${panel.id}`;
            void navigate({ hash: next, search }, { replace: true });
          }}
        />
      ))}
    </div>
  );
}

function PanelRow({
  panel,
  open,
  visit,
  onToggle,
}: {
  panel: BoardPanel;
  open: boolean;
  visit: number;
  onToggle: () => void;
}) {
  const base = useId();
  const titleId = `${base}-titulo`;
  const hintId = `${base}-pista`;
  const bodyId = `${base}-panel`;
  const nesting = useMemo(() => ({ title: panel.title, visit }), [panel.title, visit]);
  const Icon = panel.icon;
  return (
    <section
      data-panel={panel.id}
      className={cn(
        'scroll-mt-20 border lg:scroll-mt-24',
        // Cerrado y con algo pendiente va en amarillo, para verlo de un vistazo
        panel.alert && !open ? 'bg-pending' : 'bg-surface',
        open
          ? // La franja azul de arriba y las esquinas rectas son las de las tarjetas del rediseño
            "relative rounded-b-[1.3rem] border-line-strong before:absolute before:-inset-x-px before:-top-px before:h-1.5 before:bg-primary before:content-['']"
          : 'rounded-[1.1rem] border-line',
      )}
    >
      <h2 className="m-0">
        <button
          type="button"
          data-panel-header={panel.id}
          aria-expanded={open}
          aria-controls={bodyId}
          aria-labelledby={titleId}
          aria-describedby={hintId}
          onClick={onToggle}
          className={cn(
            'flex w-full items-center gap-3 px-4 py-4 text-left sm:gap-4 sm:px-5',
            open ? 'pt-6' : 'rounded-[1.1rem]',
            !open && (panel.alert ? 'hover:bg-warning-soft' : 'hover:bg-muted'),
          )}
        >
          <span
            aria-hidden
            className={cn(
              'grid size-11 shrink-0 place-items-center rounded-full',
              open ? 'bg-primary text-primary-fg' : 'bg-primary-soft text-primary-ink',
            )}
          >
            <Icon strokeWidth={2} className="size-5" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span id={titleId} className="text-xl font-extrabold tracking-tight text-heading">
              {panel.title}
            </span>
            <span
              id={hintId}
              className={cn(
                'text-sm',
                panel.status && panel.alert
                  ? 'font-semibold text-warning'
                  : 'font-normal text-fg-muted',
              )}
            >
              {panel.status ?? panel.hint}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className={cn(
              'size-5 shrink-0 text-fg-muted transition-transform',
              open && 'rotate-180',
            )}
          />
        </button>
      </h2>
      <div id={bodyId} hidden={!open} className="border-t border-line px-4 pt-5 pb-6 sm:px-5">
        {visit > 0 ? (
          <CardNestingContext value={nesting}>
            <Suspense fallback={<LoadingState />}>
              <panel.Content />
            </Suspense>
          </CardNestingContext>
        ) : null}
      </div>
    </section>
  );
}
