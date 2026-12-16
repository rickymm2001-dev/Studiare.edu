// La columna de la izquierda de Cursos y precios. El buscador, que sugiere mientras se escribe cursos, unidades y clases,
// y la lista de cursos con lo que le falta a cada uno
import { EyeOff } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { cn } from '@/ui/cn';
import { TextField } from '@/ui/components/field';
import { text } from '../courseAdminState';
import { namingState } from '../people/naming';
import { searchPrices, type CourseSheet, type CourseStatus, type SearchHit } from './pricesModel';

const copy = text.prices;

export function CourseSearch({
  sheets,
  onPick,
}: {
  sheets: readonly CourseSheet[];
  onPick: (hit: SearchHit) => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const hits = useMemo(() => searchPrices(query, sheets), [query, sheets]);
  const open = query.trim().length >= 2;
  const pick = (hit: SearchHit) => {
    onPick(hit);
    setQuery('');
    setActive(0);
  };
  return (
    <div className="relative border-b border-line pb-4 [&_label]:pb-2 [&_label]:text-xl [&_label]:tracking-tight">
      <TextField
        label={copy.searchLabel}
        placeholder={copy.searchPlaceholder}
        value={query}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && hits[active] ? `${listId}-${String(active)}` : undefined}
        autoComplete="off"
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (!open) return;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive((index) => Math.min(index + 1, Math.max(hits.length - 1, 0)));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
          } else if (event.key === 'Enter' && hits[active]) {
            event.preventDefault();
            pick(hits[active]);
          } else if (event.key === 'Escape') {
            setQuery('');
          }
        }}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={copy.searchLabel}
          className="mt-1 flex flex-col overflow-hidden rounded-md border-[1.5px] border-line-strong bg-surface"
        >
          {hits.length === 0 ? (
            <li
              role="option"
              aria-disabled="true"
              aria-selected="false"
              className="px-4 py-3 text-sm text-fg-muted"
            >
              {copy.searchEmpty}
            </li>
          ) : (
            hits.map((hit, index) => (
              <li
                key={hit.key}
                id={`${listId}-${String(index)}`}
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(hit);
                }}
                onMouseEnter={() => {
                  setActive(index);
                }}
                className={cn(
                  'flex min-h-touch cursor-pointer flex-col justify-center px-4 py-2',
                  index === active && 'bg-primary-soft',
                )}
              >
                <span className="font-semibold text-fg">{hit.title}</span>
                <span className="text-sm text-fg-muted">
                  {hit.context
                    ? `${copy.searchKinds[hit.kind]} de ${hit.context}`
                    : copy.searchKinds[hit.kind]}
                </span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

function statusText(status: CourseStatus): { text: string; tone: string } {
  const waiting = [
    status.pending > 0 ? copy.status.pending(status.pending) : null,
    status.missing > 0 ? copy.status.missing(status.missing) : null,
  ].filter(Boolean);
  if (waiting.length > 0) {
    return { text: waiting.join(' • '), tone: 'font-semibold text-warning' };
  }
  if (status.hidden) return { text: copy.status.hidden, tone: 'font-semibold text-fg-muted' };
  if (!status.published) return { text: copy.status.unpublished, tone: 'text-fg-muted' };
  return { text: copy.status.done, tone: 'font-semibold text-success' };
}

export function CourseList({
  statuses,
  current,
  onPick,
}: {
  statuses: readonly CourseStatus[];
  current: string;
  onPick: (id: string) => void;
}) {
  return (
    <nav aria-label={copy.coursesTitle} className="flex flex-col gap-3">
      <ul className="flex gap-3 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        {statuses.map((status) => {
          const shown = statusText(status);
          const selected = status.subjectId === current;
          return (
            <li key={status.subjectId} className="max-w-64 shrink-0 lg:max-w-none">
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => {
                  onPick(status.subjectId);
                }}
                className={cn(
                  'flex min-h-20 w-full flex-col items-start justify-center gap-0.5 rounded-r-[1.1rem] border bg-surface py-3 pr-4 text-left hover:bg-muted',
                  selected
                    ? 'border-line-strong pl-5 shadow-[inset_7px_0_0_var(--color-primary)]'
                    : 'border-line-strong pl-5',
                )}
              >
                <span
                  className={cn(
                    'text-xl font-bold tracking-tight',
                    status.published || status.pending > 0 ? 'text-heading' : 'text-fg-muted',
                  )}
                >
                  {status.title}
                </span>
                <span className={cn('text-sm', shown.tone)}>{shown.text}</span>
                {status.hiddenLessons > 0 && !status.hidden ? (
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-warning">
                    <EyeOff aria-hidden className="size-4 shrink-0" />
                    {copy.status.hiddenLessons(status.hiddenLessons)}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-fg-muted">
        {copy.newCourse}{' '}
        <Link
          to={panelsNav.paths.adminPeople}
          state={namingState('instructor')}
          className="font-semibold text-primary-ink underline underline-offset-2"
        >
          {copy.newCourseLink}
        </Link>{' '}
        {copy.newCourseOwn}{' '}
        <Link
          to={panelsNav.paths.instructorCourses}
          className="font-semibold text-primary-ink underline underline-offset-2"
        >
          {copy.newCourseOwnLink}
        </Link>
      </p>
    </nav>
  );
}
