// Personas (/admin/personas). El dueño busca a alguien por su correo o su nombre y le prende o apaga Administrador,
// Instructor o Promotor desde una sola tarjeta, con su bitácora a la vista. Usa las funciones de servidor que ya existen.
// Las pantallas de Usuarios, Instructores y Promotores siguen como están
import { useRef, useState, type SyntheticEvent } from 'react';
import { useCloud } from '@/app/cloudState';
import { RoleGuard } from '@/app/layout/RoleGuard';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { peopleApi } from '@/data/admin/people/api';
import {
  SEARCH_MIN_LENGTH,
  type PeopleApi,
  type PeopleFailure,
  type Person,
} from '@/data/admin/people/peopleApi';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { failureText } from './failureText';
import { PersonCard } from './PersonCard';
import { RetryNotice } from './RetryNotice';

const text = peopleLaneText;

type Search =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'failed'; reason: PeopleFailure }
  | { status: 'ready'; people: Person[]; total: number };

export function PeopleScreen({ api = peopleApi }: { api?: PeopleApi }) {
  const cloudState = useCloud((store) => store.state);
  const caller = cloudState.status === 'linked' ? cloudState.identity : null;
  const [draft, setDraft] = useState('');
  const [tooShort, setTooShort] = useState(false);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<Search>({ status: 'idle' });
  const [openId, setOpenId] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);

  const run = async (value: string) => {
    setSearch({ status: 'loading' });
    const result = await api.search(value);
    setSearch(
      result.ok
        ? { status: 'ready', people: result.value.people, total: result.value.total }
        : { status: 'failed', reason: result.reason },
    );
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const value = draft.trim();
    if (value.length < SEARCH_MIN_LENGTH) {
      setTooShort(true);
      return;
    }
    setTooShort(false);
    setQuery(value);
    setOpenId(null);
    void run(value);
  };

  const people = search.status === 'ready' ? search.people : [];
  const open = people.find((person) => person.id === openId) ?? null;

  const updatePerson = (updated: Person) => {
    setSearch((current) =>
      current.status === 'ready'
        ? {
            ...current,
            people: current.people.map((person) => (person.id === updated.id ? updated : person)),
          }
        : current,
    );
  };

  return (
    <>
      <ScreenHeader title={text.title} description={text.description} />
      <div className="flex max-w-3xl flex-col gap-5">
        <form
          noValidate
          role="search"
          onSubmit={submit}
          className="flex flex-col items-start gap-3"
        >
          <TextField
            ref={searchBox}
            label={text.search.label}
            hint={text.search.hint}
            error={tooShort ? text.search.tooShort : null}
            className="w-full"
            type="text"
            inputMode="email"
            autoComplete="off"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
          <Button type="submit" disabled={search.status === 'loading'}>
            {search.status === 'loading' ? text.search.searching : text.search.button}
          </Button>
        </form>

        <div aria-live="polite">
          {search.status === 'idle' ? (
            <p className="text-sm text-fg-muted">{text.search.guide}</p>
          ) : null}
          {search.status === 'loading' ? <LoadingState label={text.search.searching} /> : null}
          {search.status === 'ready' && search.people.length === 0 ? (
            <EmptyState title={text.search.none} description="" />
          ) : null}
          {search.status === 'ready' && search.people.length > 0 ? (
            <p className="text-sm text-fg-muted">
              {text.search.count(search.people.length, search.total)}
            </p>
          ) : null}
        </div>
        {search.status === 'failed' ? (
          <RetryNotice
            title={text.search.failed}
            description={failureText(search.reason)}
            onRetry={() => {
              void run(query);
            }}
          />
        ) : null}

        {search.status === 'ready' && search.people.length > 0 ? (
          <ul
            aria-label={text.search.resultsLabel}
            className="flex flex-col divide-y divide-line border-y border-line"
          >
            {search.people.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center gap-3 py-3">
                <Avatar name={person.alias} className="size-10 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">{person.alias}</p>
                  <p className="break-all text-sm text-fg-muted">
                    {person.email ?? text.search.noEmail}
                  </p>
                </div>
                <Badge>{text.roleName(person.role)}</Badge>
                <Button
                  variant="secondary"
                  aria-label={text.search.openLabel(person.alias)}
                  aria-pressed={openId === person.id}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    setOpenId(person.id);
                  }}
                >
                  {text.search.open}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}

        {open ? (
          <PersonCard
            key={open.id}
            api={api}
            person={open}
            callerRole={caller?.role ?? 'student'}
            callerId={caller?.authId ?? null}
            onRoleChanged={updatePerson}
            onClose={() => {
              setOpenId(null);
              // El foco regresa al botón que abrió la tarjeta
              const target = opener.current;
              requestAnimationFrame(() => {
                (target ?? searchBox.current)?.focus();
              });
            }}
          />
        ) : null}
      </div>
    </>
  );
}

/** La ruta. Solo admin y dueño, igual que el resto del área de administración */
export function PeopleRoute() {
  return (
    <RoleGuard allow={['admin', 'owner']} area="admin">
      <PeopleScreen />
    </RoleGuard>
  );
}
