// Las cifras de arriba de Personas, en pastel plano. Todas salen del servidor. Cada una que filtra la tabla se cuenta con
// esa misma lista, así la cifra y lo que se ve al tocarla coinciden. La de sin contraseña abre su lista. Una cifra que el
// servidor no sabe contar todavía no sale. En cero van en gris, para que el color solo avise cuando hay algo
import { Check } from 'lucide-react';
import type { DirectoryApi, DirectoryFilter } from '@/data/admin/people/directoryTypes';
import type { OpeningToolsApi } from '@/data/admin/openingTools';
import { peopleLaneText } from '@/i18n/lanes/people';
import { cn } from '@/ui/cn';
import { useOpeningLoad } from './useOpeningLoad';
import { usePeopleLoad } from './usePeopleLoad';

const copy = peopleLaneText.counts;

/** Lo que pone una cifra al tocarla. activeStudents son el rol Alumnos y el estado Activa juntos */
export type CountFilter = DirectoryFilter | 'activeStudents';

/**
 * Los alumnos activos, contados con la lista que se ve al tocar su cifra. Si la base todavía no sabe filtrar por estado,
 * todos los alumnos, y así se dice
 */
async function countStudents(directory: DirectoryApi) {
  const page = { query: '', filter: 'student' as const, page: 0, pageSize: 1 };
  const active = await directory.list({ ...page, state: 'active' });
  if (active.ok) return { ok: true as const, value: { total: active.value.total, active: true } };
  if (active.reason !== 'invalid') return active;
  const every = await directory.list(page);
  return every.ok
    ? { ok: true as const, value: { total: every.value.total, active: false } }
    : every;
}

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
  filter: CountFilter;
  onFilter: (filter: CountFilter) => void;
  /** Abrir la lista de las cuentas sin contraseña */
  onOpenPending: () => void;
  /** Si el servidor ya tiene las herramientas de la apertura, para no ofrecer dar acceso a varios antes de tiempo */
  onToolsReady?: (ready: boolean) => void;
  /** Cambia cuando algo movió las cifras, para leerlas otra vez */
  version: number;
}) {
  const key = String(version);
  const students = usePeopleLoad(() => countStudents(directory), key);
  const instructors = usePeopleLoad(
    () => directory.list({ query: '', filter: 'instructor', page: 0, pageSize: 1 }),
    key,
  );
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

  const toggle = (next: CountFilter) => () => {
    onFilter(filter === next ? 'all' : next);
  };

  return (
    <ul aria-label={copy.label} className="m-0 grid list-none grid-cols-2 gap-2 p-0 lg:grid-cols-4">
      {students.state.status === 'loading' ? <Placeholder /> : null}
      {students.state.status === 'ready' ? (
        <Count
          tone="bg-primary-soft"
          value={students.state.value.total}
          title={students.state.value.active ? copy.activeStudents : copy.students}
          hint={students.state.value.active ? copy.seeActiveStudents : copy.seeStudents}
          pressed={filter === (students.state.value.active ? 'activeStudents' : 'student')}
          onClick={toggle(students.state.value.active ? 'activeStudents' : 'student')}
        />
      ) : null}
      {instructors.state.status === 'loading' ? <Placeholder /> : null}
      {instructors.state.status === 'ready' ? (
        <Count
          tone="bg-primary-soft"
          value={instructors.state.value.total}
          title={copy.instructors}
          hint={copy.seeInstructors}
          pressed={filter === 'instructor'}
          onClick={toggle('instructor')}
        />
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
