// Las cifras de arriba de Personas, en pastel plano. Todas salen del servidor. Las que tienen un filtro que les corresponde
// lo ponen al tocarlas. Una cifra que el servidor no sabe contar todavía no sale
import type { ReactNode } from 'react';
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
  version,
}: {
  directory: DirectoryApi;
  opening: OpeningToolsApi;
  filter: DirectoryFilter;
  onFilter: (filter: DirectoryFilter) => void;
  /** Cambia cuando algo movió las cifras, para leerlas otra vez */
  version: number;
}) {
  const key = String(version);
  const counts = usePeopleLoad(() => directory.counts(), key);
  const suspended = usePeopleLoad(
    () => directory.list({ query: '', filter: 'suspended', page: 0, pageSize: 1 }),
    key,
  );
  const waiting = useOpeningLoad(() => opening.withoutPassword(0, 1), key);

  const values = counts.state.status === 'ready' ? counts.state.value : null;
  const toggle = (next: DirectoryFilter) => () => {
    onFilter(filter === next ? 'all' : next);
  };

  return (
    <ul aria-label={copy.label} className="m-0 grid list-none grid-cols-2 gap-2 p-0 lg:grid-cols-4">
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
            tone="bg-success-soft"
            value={values.activeInstructors}
            title={copy.activeInstructors}
            hint={copy.seeInstructors}
            pressed={filter === 'instructor'}
            onClick={toggle('instructor')}
          />
        </>
      ) : null}
      {waiting.state.status === 'ready' ? (
        <Count
          tone="bg-warning-soft"
          value={waiting.state.value.total}
          title={copy.noPassword}
          hint={copy.noPasswordHint}
        />
      ) : null}
      {suspended.state.status === 'ready' ? (
        <Count
          tone="bg-danger-soft"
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

function Count({
  tone,
  value,
  title,
  hint,
  pressed,
  onClick,
}: {
  tone: string;
  value: number;
  title: string;
  hint: string;
  pressed?: boolean;
  onClick?: () => void;
}) {
  const inside: ReactNode = (
    <>
      <span className="text-2xl leading-none font-extrabold tracking-tight text-fg tabular-nums">
        {value.toLocaleString('es-MX')}
      </span>
      <span className="text-sm font-semibold text-fg">{title}</span>
      <span className="text-xs text-fg-muted">{hint}</span>
    </>
  );
  const shape = cn('flex h-full w-full flex-col gap-1 rounded-lg border p-3 text-left', tone);
  return (
    <li>
      {onClick ? (
        <button
          type="button"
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
      ) : (
        <div className={cn(shape, 'border-transparent')}>{inside}</div>
      )}
    </li>
  );
}
