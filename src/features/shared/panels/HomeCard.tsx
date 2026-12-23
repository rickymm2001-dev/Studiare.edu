// Tarjeta de Inicio en los paneles. Dice de qué periodo es, lee lo suyo por su lado y tiene su propia carga, su falla con
// Reintentar y su vacío, así que una que falla no se lleva a las demás. Abajo enlaza al apartado donde se resuelve
import { ArrowRight, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { BoardCard } from '@/features/admin/board/BoardCard';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';

const text = panelFrameText.card;

/** missing es que el servidor todavía no tiene la función. No es una falla y no se reintenta */
export type HomeResult<T> = { ok: true; value: T } | { ok: false; missing?: boolean };

type State<T> = { status: 'loading' | 'failed' | 'missing' } | { status: 'ready'; value: T };

/** Lee al montar y cada vez que cambia version. Volver a leer no quita lo que ya se veía, y lo que llega tarde se descarta */
function useHomeLoad<T>(load: () => Promise<HomeResult<T>>, version: number) {
  const [state, setState] = useState<State<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  useEffect(() => {
    let stopped = false;
    const read = async (): Promise<HomeResult<T>> => {
      try {
        return await loadRef.current();
      } catch {
        return { ok: false };
      }
    };
    void read().then((result) => {
      if (stopped) return;
      setState(
        result.ok
          ? { status: 'ready', value: result.value }
          : { status: result.missing ? 'missing' : 'failed' },
      );
    });
    return () => {
      stopped = true;
    };
  }, [version, tick]);
  return {
    state,
    retry: () => {
      setState({ status: 'loading' });
      setTick((value) => value + 1);
    },
  };
}

export function HomeCard<T>({
  title,
  period,
  icon: Icon,
  link,
  load,
  version = 0,
  className,
  children,
}: {
  title: string;
  /** De cuándo son los datos */
  period: string;
  icon: LucideIcon;
  /** A dónde se resuelve. Sin él la tarjeta no enlaza */
  link?: { to: string; label: string } | undefined;
  load: () => Promise<HomeResult<T>>;
  /** Cambia para volver a leer, al regresar a Inicio o cuando algo se resolvió en otro apartado */
  version?: number;
  className?: string;
  children: (value: T) => ReactNode;
}) {
  const id = useId();
  const { state, retry } = useHomeLoad(load, version);
  return (
    <BoardCard
      id={id}
      title={title}
      icon={<Icon strokeWidth={2} />}
      line={period}
      {...(className ? { className } : {})}
    >
      <div className="mt-4 flex flex-1 flex-col gap-3">
        {state.status === 'loading' ? <LoadingState label={text.loading(title)} /> : null}
        {state.status === 'missing' ? <Muted>{text.missing}</Muted> : null}
        {state.status === 'failed' ? (
          <div role="alert" className="flex flex-col items-start gap-2">
            <p className="m-0 text-sm text-danger">{text.failed}</p>
            <Button variant="secondary" size="sm" aria-label={text.retryFor(title)} onClick={retry}>
              {text.retry}
            </Button>
          </div>
        ) : null}
        {state.status === 'ready' ? children(state.value) : null}
      </div>
      {link ? (
        <Link
          to={link.to}
          className="mt-3 inline-flex min-h-touch items-center gap-1.5 self-start text-sm font-semibold text-primary-ink underline underline-offset-4"
        >
          {link.label}
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      ) : null}
    </BoardCard>
  );
}

/** Lo que dice una tarjeta cuando no hay nada, o una nota chica */
export function Muted({ children }: { children: ReactNode }) {
  return <p className="m-0 text-sm text-fg-muted">{children}</p>;
}

/** Una cifra grande con su nombre */
export function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse gap-1">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="m-0 text-2xl leading-none font-extrabold tracking-tight text-heading tabular-nums">
        {value}
      </dd>
    </div>
  );
}

/** El número principal de una tarjeta, ya con su unidad */
export function Headline({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 text-xl leading-tight font-extrabold tracking-tight text-heading tabular-nums">
      {children}
    </p>
  );
}

/** Renglones de dos partes, el nombre a la izquierda y su dato a la derecha */
export function Rows({
  label,
  rows,
}: {
  label: string;
  rows: readonly { key: string; name: ReactNode; value: ReactNode }[];
}) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col divide-y divide-line p-0 text-sm">
      {rows.map((row) => (
        <li key={row.key} className="flex items-baseline justify-between gap-3 py-2">
          <span className="min-w-0 break-words text-fg">{row.name}</span>
          <span className="shrink-0 font-semibold text-fg tabular-nums">{row.value}</span>
        </li>
      ))}
    </ul>
  );
}
