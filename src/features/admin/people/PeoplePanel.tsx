// Personas, un panel de Administración, como en las láminas 4 y 5 de Ricardo. Una tabla con todas las cuentas, que se filtra
// o se busca, con el rol y la comisión a la mano. Al abrir a alguien su ficha sale debajo. Las reglas de quién puede mover
// a quién las aplica el servidor. El correo buscado viaja en el cuerpo de la consulta y nunca en la dirección
import { useRef, useState, type SyntheticEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { useCloud } from '@/app/cloudState';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { directoryApi, instructorFileApi, peopleApi } from '@/data/admin/people/api';
import type {
  DirectoryApi,
  DirectoryFilter,
  DirectoryRow,
} from '@/data/admin/people/directoryTypes';
import { openingToolsApi, type OpeningToolsApi } from '@/data/admin/openingTools';
import type { InstructorFileApi } from '@/data/admin/people/instructorFileTypes';
import type { PeopleApi } from '@/data/admin/people/peopleApi';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { ActionNote } from '../CourseAdminShared';
import { usePanelTarget } from '../panelTarget';
import { TablePages } from '../TablePages';
import { FIRST_SIZE } from '../pageList';
import { failureText } from './failureText';
import { namingOf, type Naming } from './naming';
import { PeopleTable } from './PeopleTable';
import { BatchAccess } from './BatchAccess';
import { PendingPasswords } from './PendingPasswords';
import { PersonCard } from './PersonCard';
import { RetryNotice } from './RetryNotice';
import { usePeopleLoad } from './usePeopleLoad';

const text = peopleLaneText;

/** De dónde se vino a nombrar a alguien, para regresar ahí */
const CAME_FROM: Record<Naming, string> = {
  instructor: panelsNav.paths.adminCourses,
  promoter: panelsNav.paths.adminCommissions,
};

const FILTERS = ['all', 'student', 'instructor', 'admin', 'promoter', 'suspended'] as const;

interface Query {
  words: string;
  filter: DirectoryFilter;
  page: number;
  size: number;
}

const EVERYONE: Query = { words: '', filter: 'all', page: 0, size: FIRST_SIZE };

export function PeoplePanel({
  api = peopleApi,
  directory = directoryApi,
  files = instructorFileApi,
  courses = courseAdminApi,
  opening = openingToolsApi,
}: {
  api?: PeopleApi;
  directory?: DirectoryApi;
  files?: InstructorFileApi;
  courses?: CourseAdminApi;
  /** Las herramientas de la apertura. Las cuentas sin contraseña y dar acceso a varios */
  opening?: OpeningToolsApi;
}) {
  const cloudState = useCloud((store) => store.state);
  const caller = cloudState.status === 'linked' ? cloudState.identity : null;
  const { target, key } = usePanelTarget();
  const naming = namingOf(useLocation().state);
  const wanted = target?.person ?? null;

  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState<Query>(EVERYONE);
  // La ficha abierta. Antes de que llegue su renglón, como al venir de otro panel, solo se sabe quién es
  const [openId, setOpenId] = useState<string | null>(null);
  const [kept, setKept] = useState<DirectoryRow | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // false cuando el servidor todavía no tiene las herramientas de la apertura
  const [toolsReady, setToolsReady] = useState(true);
  const table = useRef<HTMLDivElement>(null);
  const recount = useRecount();

  // Cada llegada desde otro panel abre a quien trae, o empieza en la lista si se viene a nombrar a alguien
  const [seen, setSeen] = useState<string | null>(null);
  if (seen !== key) {
    setSeen(key);
    if (wanted) {
      const words = wanted.email ?? wanted.alias ?? '';
      setDraft(words);
      setQuery({ ...EVERYONE, words });
      setOpenId(wanted.userId);
      setKept(null);
      setNote(null);
    } else if (naming) {
      setOpenId(null);
      setKept(null);
      setNote(null);
    }
  }

  const { state, busy, reload, refresh } = usePeopleLoad(
    () =>
      directory.list({
        query: query.words,
        filter: query.filter,
        page: query.page,
        pageSize: query.size,
      }),
    JSON.stringify(query),
  );
  const rows = state.status === 'ready' ? state.value.rows : [];
  const total = state.status === 'ready' ? state.value.total : 0;
  const open =
    openId === null
      ? null
      : (rows.find((row) => row.userId === openId) ?? (kept?.userId === openId ? kept : null));

  const ask = (next: Query) => {
    setNote(null);
    setQuery(next);
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    setOpenId(null);
    ask({ ...query, words: draft.trim(), page: 0 });
  };

  const close = () => {
    const id = openId;
    setOpenId(null);
    // El foco regresa al nombre que la abrió
    requestAnimationFrame(() => {
      table.current?.querySelector<HTMLElement>(`[data-person="${id ?? ''}"]`)?.focus();
    });
  };

  return (
    <div className="flex flex-col gap-4">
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
      <form
        noValidate
        role="search"
        onSubmit={submit}
        className="flex flex-wrap items-end gap-3 border-b border-line pb-4"
      >
        <TextField
          label={text.search.label}
          placeholder={text.search.placeholder}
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
          label={text.search.filterLabel}
          value={query.filter}
          options={FILTERS.map((value) => ({ value, label: text.search.filters[value] }))}
          onChange={(event) => {
            const filter = FILTERS.find((value) => value === event.target.value) ?? 'all';
            setOpenId(null);
            ask({ ...query, filter, page: 0 });
          }}
        />
        <Button type="submit" variant="secondary">
          {text.search.button}
        </Button>
      </form>

      {/* Las herramientas de la apertura. Cerradas no estorban a la tabla, y al nombrar a alguien no salen */}
      {naming ? null : (
        <div className="flex flex-col gap-2">
          <PendingPasswords api={opening} onLoaded={setToolsReady} />
          <BatchAccess
            api={opening}
            courses={courses}
            available={toolsReady}
            onGiven={() => {
              refresh();
              recount();
            }}
          />
        </div>
      )}

      <ActionNote note={note === null ? null : { kind: 'ok', text: note }} />
      <p aria-live="polite" className="sr-only">
        {busy ? text.search.searching : state.status === 'ready' ? text.search.count(total) : ''}
      </p>
      {state.status === 'loading' ? <LoadingState label={text.search.searching} /> : null}
      {state.status === 'failed' ? (
        <RetryNotice
          title={text.search.failed}
          description={
            // Con el servidor de antes el filtro de suspendidas no existe y la base contesta que el filtro no vale
            query.filter === 'suspended' && state.reason === 'invalid'
              ? text.search.suspendedUnavailable
              : failureText(state.reason)
          }
          onRetry={reload}
        />
      ) : null}
      {state.status === 'ready' && rows.length === 0 ? (
        <EmptyState title={text.search.none} description="" />
      ) : null}
      {state.status === 'ready' && rows.length > 0 ? (
        <div ref={table} className="flex flex-col gap-3 border-b border-line pb-5">
          <PeopleTable
            api={api}
            rows={rows}
            callerRole={caller?.role ?? 'student'}
            callerId={caller?.authId ?? null}
            openId={openId}
            busy={busy}
            onOpen={(person) => {
              setNote(null);
              setKept(person);
              setOpenId(person.userId);
            }}
            onChanged={(person, done) => {
              setNote(done);
              setKept((before) => (before?.userId === person.userId ? person : before));
              refresh();
              recount();
            }}
          />
          <TablePages
            page={query.page}
            size={query.size}
            total={total}
            disabled={busy}
            onPage={(page) => {
              ask({ ...query, page });
            }}
            onSize={(size) => {
              ask({ ...query, size, page: 0 });
            }}
          />
        </div>
      ) : null}

      {open ? (
        <PersonCard
          // El rol cambia qué ficha es, así que se arma otra vez
          key={`${open.userId}-${open.role}`}
          api={api}
          directory={directory}
          files={files}
          courses={courses}
          opening={opening}
          person={open}
          callerRole={caller?.role ?? 'student'}
          isSelf={open.userId === (caller?.authId ?? null)}
          fileFirst={target?.instructorFile === true && open.userId === wanted?.userId}
          onChanged={() => {
            refresh();
            recount();
          }}
          onDeleted={(done) => {
            // La ficha se cierra, porque esa persona ya no existe, y la tabla se lee otra vez sin ella
            setOpenId(null);
            setKept(null);
            setNote(done);
            refresh();
            recount();
          }}
          onClose={close}
        />
      ) : null}
    </div>
  );
}
