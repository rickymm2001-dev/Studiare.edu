// La columna de la izquierda de Cursos y precios. El buscador, que sugiere mientras se escribe cursos, unidades y clases,
// y la lista de cursos con lo que le falta a cada uno
import { EyeOff, Search } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { cn } from '@/ui/cn';
import { TextField } from '@/ui/components/field';
import { SubjectTile } from '@/ui/components/subject-tile';
import { text } from '../courseAdminState';
import { namingState } from '../people/naming';
import { courseIcon } from './courseIcon';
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
    <div className="relative [&_input]:min-h-10 [&_input]:text-sm max-sm:[&_input]:min-h-touch">
      <TextField
        label={copy.searchLabel}
        labelHidden
        icon={<Search aria-hidden />}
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
          className="mt-1 flex flex-col overflow-hidden rounded-md border border-line-strong bg-surface"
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
                  'flex min-h-touch cursor-pointer flex-col justify-center px-3 py-1.5 text-sm',
                  index === active && 'bg-primary-soft',
                )}
              >
                <span className="font-semibold text-fg">{hit.title}</span>
                <span className="text-xs text-fg-muted">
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

function statusText(status: CourseStatus): { text: string; tone: string; dot: string } {
  const waiting = [
    status.pending > 0 ? copy.status.pending(status.pending) : null,
    status.missing > 0 ? copy.status.missing(status.missing) : null,
  ].filter(Boolean);
  if (waiting.length > 0) {
    return { text: waiting.join(' • '), tone: 'text-warning', dot: 'bg-warning' };
  }
  if (status.hidden) {
    return { text: copy.status.hidden, tone: 'text-fg-muted', dot: 'bg-line-strong' };
  }
  if (!status.published) {
    return { text: copy.status.unpublished, tone: 'text-fg-muted', dot: 'bg-line-strong' };
  }
  return { text: copy.status.done, tone: 'text-fg-muted', dot: 'bg-success' };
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
      <ul className="m-0 flex list-none gap-1 overflow-x-auto p-0 pb-1 xl:flex-col xl:overflow-visible xl:pb-0">
        {statuses.map((status) => {
          const shown = statusText(status);
          const selected = status.subjectId === current;
          return (
            <li key={status.subjectId} className="max-w-64 shrink-0 xl:max-w-none">
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => {
                  onPick(status.subjectId);
                }}
                className={cn(
                  'flex min-h-touch w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left',
                  selected ? 'bg-primary-soft' : 'hover:bg-muted',
                )}
              >
                <SubjectTile {...courseIcon(status.title)} size="sm" />
                <span className="flex min-w-0 flex-col">
                  <span
                    className={cn(
                      'text-sm font-semibold',
                      status.published || status.pending > 0 ? 'text-heading' : 'text-fg-muted',
                    )}
                  >
                    {status.title}
                  </span>
                  <span className={cn('flex items-baseline gap-1.5 text-xs', shown.tone)}>
                    <span
                      aria-hidden
                      className={cn('size-1.5 shrink-0 -translate-y-px rounded-full', shown.dot)}
                    />
                    <span>{shown.text}</span>
                  </span>
                  {status.hiddenLessons > 0 && !status.hidden ? (
                    <span className="inline-flex items-center gap-1 text-xs text-warning">
                      <EyeOff aria-hidden className="size-3.5 shrink-0" />
                      {copy.status.hiddenLessons(status.hiddenLessons)}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="m-0 text-xs text-fg-muted">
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
