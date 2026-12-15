// Personas, un panel de Administración. Una sola lista con todas las cuentas, que se filtra por rol o se acota por correo
// o nombre. Al abrir a alguien su tarjeta toma el lugar de su renglón, con todo lo que se le puede cambiar. Las reglas
// de quién puede mover a quién las aplica el servidor
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { useCloud } from '@/app/cloudState';
import { AUDIENCE } from '@/config/audience';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { peopleApi } from '@/data/admin/people/api';
import {
  SEARCH_MIN_LENGTH,
  type PeopleApi,
  type PeopleFailure,
  type Person,
} from '@/data/admin/people/peopleApi';
import { USERS_PAGE_SIZE } from '@/data/cloud/adminUsers';
import type { Role } from '@/data/schemas/common';
import { filterableRoles } from '@/engines/roles';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { Pager } from '../CourseAdminShared';
import { failureText } from './failureText';
import { namingOf, type Naming } from './naming';
import { PersonCard } from './PersonCard';
import { RetryNotice } from './RetryNotice';

const text = peopleLaneText;

/** De dónde se vino a nombrar a alguien, para regresar ahí */
const CAME_FROM: Record<Naming, string> = {
  instructor: panelsNav.paths.adminCourses,
  promoter: panelsNav.paths.adminCommissions,
};

interface Query {
  words: string;
  role: Role | '';
  page: number;
}

type Found =
  | { status: 'loading' }
  | { status: 'failed'; reason: PeopleFailure }
  | { status: 'ready'; people: Person[]; total: number };

export function PeoplePanel({
  api = peopleApi,
  courses = courseAdminApi,
}: {
  api?: PeopleApi;
  courses?: CourseAdminApi;
}) {
  const cloudState = useCloud((store) => store.state);
  const caller = cloudState.status === 'linked' ? cloudState.identity : null;
  const [draft, setDraft] = useState('');
  const [tooShort, setTooShort] = useState(false);
  const [query, setQuery] = useState<Query>({ words: '', role: '', page: 0 });
  const [found, setFound] = useState<Found>({ status: 'loading' });
  const [openId, setOpenId] = useState<string | null>(null);
  const location = useLocation();
  const { key } = location;
  const naming = namingOf(location.state);
  // Cada llegada por un botón de nombrar empieza en la lista, sin la tarjeta que se haya quedado abierta
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    if (naming) setOpenId(null);
  }
  const list = useRef<HTMLUListElement>(null);
  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  });

  useEffect(() => {
    let stopped = false;
    void apiRef.current
      .search(query.words, query.role === '' ? null : query.role, query.page)
      .then((result) => {
        if (stopped) return;
        setFound(
          result.ok
            ? { status: 'ready', people: result.value.people, total: result.value.total }
            : { status: 'failed', reason: result.reason },
        );
      });
    return () => {
      stopped = true;
    };
  }, [query]);

  const ask = (next: Query) => {
    setOpenId(null);
    setFound({ status: 'loading' });
    setQuery(next);
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const words = draft.trim();
    // Vacío vuelve a la lista completa
    if (words.length > 0 && words.length < SEARCH_MIN_LENGTH) {
      setTooShort(true);
      return;
    }
    setTooShort(false);
    ask({ ...query, words, page: 0 });
  };

  const updatePerson = (updated: Person) => {
    setFound((current) =>
      current.status === 'ready'
        ? {
            ...current,
            people: current.people.map((person) => (person.id === updated.id ? updated : person)),
          }
        : current,
    );
  };

  const close = (id: string) => {
    setOpenId(null);
    // El foco regresa al botón que abrió la tarjeta, que vuelve a aparecer en su renglón
    requestAnimationFrame(() => {
      list.current?.querySelector<HTMLElement>(`[data-person="${id}"]`)?.focus();
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {naming ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-primary-soft px-4 py-3">
          <p className="min-w-0 flex-1 basis-64">{text.naming.hint[naming]}</p>
          <Link
            to={CAME_FROM[naming]}
            className="inline-flex min-h-touch items-center font-semibold text-primary-ink underline underline-offset-4"
          >
            {text.naming.back[naming]}
          </Link>
        </div>
      ) : null}
      <form noValidate role="search" onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <TextField
          label={text.search.label}
          error={tooShort ? text.search.tooShort : null}
          className="min-w-0 flex-1 basis-64"
          type="text"
          inputMode="email"
          autoComplete="off"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        <SelectField
          className="basis-44"
          label={text.search.roleLabel}
          value={query.role}
          options={[
            { value: '', label: text.search.allRoles },
            ...filterableRoles(AUDIENCE).map((role) => ({
              value: role,
              label: text.rolePlural(role),
            })),
          ]}
          onChange={(event) => {
            ask({ ...query, role: event.target.value as Role | '', page: 0 });
          }}
        />
        <Button type="submit" variant="secondary" disabled={found.status === 'loading'}>
          {text.search.button}
        </Button>
      </form>

      <div aria-live="polite">
        {found.status === 'loading' ? <LoadingState label={text.search.searching} /> : null}
        {found.status === 'ready' && found.people.length === 0 ? (
          <EmptyState title={text.search.none} description="" />
        ) : null}
        {found.status === 'ready' && found.people.length > 0 ? (
          <p className="text-sm text-fg-muted">{text.search.count(found.total)}</p>
        ) : null}
      </div>
      {found.status === 'failed' ? (
        <RetryNotice
          title={text.search.failed}
          description={failureText(found.reason)}
          onRetry={() => {
            ask({ ...query });
          }}
        />
      ) : null}

      {found.status === 'ready' && found.people.length > 0 ? (
        <>
          <ul
            ref={list}
            aria-label={text.search.resultsLabel}
            className="flex flex-col divide-y divide-line border-y border-line"
          >
            {found.people.map((person) => (
              <li key={person.id} className="py-3">
                {openId === person.id ? (
                  <PersonCard
                    api={api}
                    courses={courses}
                    person={person}
                    callerRole={caller?.role ?? 'student'}
                    callerId={caller?.authId ?? null}
                    naming={naming}
                    onRoleChanged={updatePerson}
                    onClose={() => {
                      close(person.id);
                    }}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <Avatar name={person.alias} className="size-10 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold break-words">{person.alias}</p>
                      <p className="text-sm break-all text-fg-muted">
                        {person.email ?? text.search.noEmail}
                      </p>
                    </div>
                    <Badge>{text.roleName(person.role)}</Badge>
                    <Button
                      variant="secondary"
                      data-person={person.id}
                      aria-label={text.search.openLabel(person.alias)}
                      onClick={() => {
                        setOpenId(person.id);
                      }}
                    >
                      {text.search.open}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <Pager
            page={query.page}
            total={found.total}
            pageSize={USERS_PAGE_SIZE}
            onPage={(page) => {
              ask({ ...query, page });
            }}
          />
        </>
      ) : null}
    </div>
  );
}
