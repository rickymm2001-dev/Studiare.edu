// Las cifras de arriba de Personas, en pastel plano. Todas salen del servidor. Las que tienen un filtro que les corresponde
// lo ponen al tocarlas y la de sin contraseña abre su lista. Una cifra que el servidor no sabe contar todavía no sale. En
// cero van en gris, para que el color solo avise cuando hay algo
import { Check } from 'lucide-react';
import type { DirectoryApi, DirectoryFilter } from '@/data/admin/people/directoryTypes';
import type { OpeningToolsApi } from '@/data/admin/openingTools';
import { peopleLaneText } from '@/i18n/lanes/people';
import { cn } from '@/ui/cn';
import { useOpeningLoad } from './useOpeningLoad';
import { usePeopleLoad } from './usePeopleLoad';

const copy = peopleLaneText.counts;

export function PeopleCounts({
  directory,
  opening,
  filter,
  onFilter,
  onOpenPending,
  onToolsReady,
  version,
}: {
  directory: DirectoryApi;
  opening: OpeningToolsApi;
  filter: DirectoryFilter;
  onFilter: (filter: DirectoryFilter) => void;
  /** Abrir la lista de las cuentas sin contraseña */
  onOpenPending: () => void;
  /** Si el servidor ya tiene las herramientas de la apertura, para no ofrecer dar acceso a varios antes de tiempo */
  onToolsReady?: (ready: boolean) => void;
  /** Cambia cuando algo movió las cifras, para leerlas otra vez */
  version: number;
}) {
  const key = String(version);
  const counts = usePeopleLoad(() => directory.counts(), key);
  const suspended = usePeopleLoad(
    () => directory.list({ query: '', filter: 'suspended', page: 0, pageSize: 1 }),
    key,
  );
  const waiting = useOpeningLoad(
    () => opening.withoutPassword(0, 1),
    key,
    (result) => {
      onToolsReady?.(result.ok || result.reason !== 'unavailable');
    },
  );

  const values = counts.state.status === 'ready' ? counts.state.value : null;
  const toggle = (next: DirectoryFilter) => () => {
    onFilter(filter === next ? 'all' : next);
  };

  return (
    <ul aria-label={copy.label} className="m-0 grid list-none grid-cols-2 gap-2 p-0 lg:grid-cols-4">
      {counts.state.status === 'loading' ? (
        <>
          <Placeholder />
          <Placeholder />
        </>
      ) : null}
      {values ? (
        <>
          <Count
            tone="bg-primary-soft"
            value={values.activeStudents}
            title={copy.activeStudents}
            hint={copy.seeStudents}
            pressed={filter === 'student'}
            onClick={toggle('student')}
          />
          <Count
            tone="bg-primary-soft"
            value={values.activeInstructors}
            title={copy.activeInstructors}
            hint={copy.seeInstructors}
            pressed={filter === 'instructor'}
            onClick={toggle('instructor')}
          />
        </>
      ) : null}
      {waiting.state.status === 'loading' ? <Placeholder /> : null}
      {waiting.state.status === 'ready' ? (
        <Count
          tone={waiting.state.value.total > 0 ? 'bg-warning-soft' : 'bg-muted'}
          value={waiting.state.value.total}
          title={copy.noPassword}
          hint={copy.noPasswordHint}
          onClick={onOpenPending}
        />
      ) : null}
      {waiting.state.status === 'failed' && waiting.state.reason !== 'unavailable' ? (
        <Count
          tone="bg-muted"
          value={null}
          title={copy.noPassword}
          hint={copy.noPasswordFailed}
          onClick={onOpenPending}
        />
      ) : null}
      {suspended.state.status === 'loading' ? <Placeholder /> : null}
      {suspended.state.status === 'ready' ? (
        <Count
          tone={suspended.state.value.total > 0 ? 'bg-danger-soft' : 'bg-muted'}
          value={suspended.state.value.total}
          title={copy.suspended}
          hint={copy.seeSuspended}
          pressed={filter === 'suspended'}
          onClick={toggle('suspended')}
        />
      ) : null}
    </ul>
  );
}

/** El lugar de una cifra que todavía no llega, para que la tabla no brinque */
const Placeholder = () => <li aria-hidden className="min-h-14 rounded-lg bg-muted" />;

function Count({
  tone,
  value,
  title,
  hint,
  pressed,
  onClick,
}: {
  tone: string;
  /** null cuando no se pudo contar */
  value: number | null;
  title: string;
  hint: string;
  pressed?: boolean;
  onClick: () => void;
}) {
  const inside = (
    <>
      {value === null ? null : (
        <span className="text-2xl leading-none font-extrabold tracking-tight text-fg tabular-nums">
          {value.toLocaleString('es-MX')}
        </span>
      )}
      <span className={cn('min-w-0 text-sm text-fg', pressed ? 'font-extrabold' : 'font-semibold')}>
        {title}
      </span>
      {pressed ? <Check aria-hidden className="ml-auto size-4 shrink-0 text-fg" /> : null}
      <span className="sr-only">{hint}</span>
    </>
  );
  const shape = cn(
    'flex h-full min-h-14 w-full items-center gap-2 rounded-lg border px-3 py-2 text-left',
    tone,
  );
  return (
    <li>
      <button
        type="button"
        title={hint}
        aria-pressed={pressed}
        onClick={onClick}
        className={cn(
          shape,
          'cursor-pointer hover:border-line-strong',
          pressed ? 'border-indicator' : 'border-transparent',
        )}
      >
        {inside}
      </button>
    </li>
  );
}
