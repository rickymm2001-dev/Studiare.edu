// Personas, un panel de Administración. Las cifras y una tabla con todas las cuentas, que se filtra o se busca. La lista de
// cuentas sin contraseña y dar acceso a varios se abren en cajones, para que la tabla quede arriba. Al tocar a
// alguien sale su vista rápida y desde ahí su ficha completa, en lugar de la tabla y sin cambiar la dirección. Las reglas de quién puede mover
// a quién las aplica el servidor. El correo buscado viaja en el cuerpo de la consulta y nunca en la dirección
import { LockKeyhole, UserPlus, UsersRound } from 'lucide-react';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { useCloud } from '@/app/cloudState';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { directoryApi, instructorFileApi, peopleApi } from '@/data/admin/people/api';
import type {
  DirectoryApi,
  DirectoryFilter,
  DirectoryRow,
  PersonState,
} from '@/data/admin/people/directoryTypes';
import { openingToolsApi, type OpeningToolsApi } from '@/data/admin/openingTools';
import type { InstructorFileApi } from '@/data/admin/people/instructorFileTypes';
import type { PeopleApi } from '@/data/admin/people/peopleApi';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { panelDataText } from '@/i18n/lanes/panelData';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText } from '@/i18n/lanes/people';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { SideDrawer } from '@/ui/components/side-drawer';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { ActionNote } from '../CourseAdminShared';
import { GiveAccessDrawer } from '../GiveAccess';
import { SearchSubmit } from '../SearchSubmit';
import { useCourseAdminLoad } from '../courseAdminState';
import { usePanelTarget } from '../panelTarget';
import { TablePages } from '../TablePages';
import { FIRST_SIZE } from '../pageList';
import { failureText } from './failureText';
import { namingOf, type Naming } from './naming';
import { PeopleCounts, type CountFilter } from './PeopleCounts';
import { PeopleTable } from './PeopleTable';
import { BatchAccess } from './BatchAccess';
import { PendingPasswords } from './PendingPasswords';
import { PersonCard } from './PersonCard';
import { PersonDrawer } from './PersonDrawer';
import { RetryNotice } from './RetryNotice';
import { personName } from './personText';
import { usePeopleLoad } from './usePeopleLoad';

const text = peopleLaneText;
const more = panelDataText.people;

/** De dónde se vino a nombrar a alguien, para regresar ahí */
const CAME_FROM: Record<Naming, string> = {
  instructor: panelsNav.paths.adminCourses,
  promoter: panelsNav.paths.adminPromoters,
};

const FILTERS = ['all', 'student', 'instructor', 'admin', 'promoter', 'suspended'] as const;
const STATES = ['active', 'no_password', 'suspended'] as const satisfies readonly PersonState[];

interface Query {
  words: string;
  filter: DirectoryFilter;
  /** null son todos. Solo se usa si la base sabe filtrar por estado, y ahí las suspendidas van aquí y no en filter */
  state: PersonState | null;
  /** Vacío son todos los cursos */
  subjectId: string;
  page: number;
  size: number;
}

/** Lo que se espera a que se deje de escribir para buscar. Enter y la lupa no esperan */
const TYPING_MS = 350;

const EVERYONE: Query = {
  words: '',
  filter: 'all',
  state: null,
  subjectId: '',
  page: 0,
  size: FIRST_SIZE,
};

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
  // La vista rápida de un renglón, antes de abrir la ficha completa
  const [preview, setPreview] = useState<DirectoryRow | null>(null);
  // A quién se le da un acceso desde su vista rápida, sin pasar por la ficha
  const [giving, setGiving] = useState<DirectoryRow | null>(null);
  const toFile = useRef(false);
  // Sube cuando algo cambió las cifras de arriba
  const [version, setVersion] = useState(0);
  // La herramienta abierta en su cajón
  const [tool, setTool] = useState<'pending' | 'batch' | null>(null);
  // false cuando el servidor todavía no tiene las herramientas de la apertura
  const [toolsReady, setToolsReady] = useState(true);
  const table = useRef<HTMLDivElement>(null);
  const recount = useRecount();

  // Cada llegada desde otro panel abre a quien trae, o empieza en la lista si se viene a nombrar a alguien
  const [seen, setSeen] = useState<string | null>(null);
  if (seen !== key) {
    setSeen(key);
    setPreview(null);
    setTool(null);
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
        ...(query.state ? { state: query.state } : {}),
        ...(query.subjectId ? { subjectId: query.subjectId } : {}),
        page: query.page,
        pageSize: query.size,
      }),
    JSON.stringify(query),
  );
  // Si la base sabe filtrar por estado y por curso. Una búsqueda que falla no lo cambia, para poder quitar el filtro
  const [detailed, setDetailed] = useState(false);
  if (state.status === 'ready' && (state.value.detailed === true) !== detailed) {
    setDetailed(!detailed);
    if (!detailed && query.filter === 'suspended') {
      setQuery({ ...query, filter: 'all', state: 'suspended' });
    }
  }
  const subjects = useCourseAdminLoad(
    () => (detailed ? courses.listSubjects() : Promise.resolve({ ok: true, value: [] })),
    detailed ? 'cursos' : '',
  );
  const courseList = subjects.state.status === 'ready' ? subjects.state.value : [];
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

  // Busca mientras se escribe. Si llega tarde la respuesta de algo que ya no está escrito, usePeopleLoad la descarta
  useEffect(() => {
    const words = draft.trim();
    if (words === query.words) return;
    const timer = setTimeout(() => {
      setNote(null);
      setQuery({ ...query, words, page: 0 });
    }, TYPING_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [draft, query]);

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    setOpenId(null);
    ask({ ...query, words: draft.trim(), page: 0 });
  };

  /** El foco regresa al nombre que abrió la vista rápida o la ficha */
  const focusName = (id: string | null) => {
    requestAnimationFrame(() => {
      table.current?.querySelector<HTMLElement>(`[data-person="${id ?? ''}"]`)?.focus();
    });
  };

  const close = () => {
    const id = openId;
    setOpenId(null);
    focusName(id);
  };

  const openFile = (person: DirectoryRow) => {
    setNote(null);
    setKept(person);
    setOpenId(person.userId);
    setPreview(null);
  };

  const pick = (filter: DirectoryFilter) => {
    setOpenId(null);
    ask({ ...query, filter, page: 0 });
  };

  // Tocar una cifra muestra justo las que cuenta, así que se suelta lo que estaba buscado
  const pickCount = (count: CountFilter) => {
    setOpenId(null);
    setDraft('');
    const wanted: Partial<Query> =
      count === 'activeStudents'
        ? { filter: 'student', state: 'active' }
        : detailed && count === 'suspended'
          ? { state: 'suspended' }
          : { filter: count };
    ask({ ...EVERYONE, ...wanted, size: query.size });
  };

  // La cifra marcada es la que cuenta justo lo que se ve
  const counted: CountFilter =
    query.subjectId !== ''
      ? 'all'
      : query.state === null
        ? query.filter
        : query.state === 'suspended' && query.filter === 'all'
          ? 'suspended'
          : query.state === 'active' && query.filter === 'student'
            ? 'activeStudents'
            : 'all';

  const changed = () => {
    refresh();
    recount();
    setVersion((value) => value + 1);
  };

  const unfiltered = query.filter === 'all' && query.state === null && query.subjectId === '';
  const filtered = query.words !== '' || !unfiltered;
  const callerRole = caller?.role ?? 'student';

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
      <ActionNote note={note === null ? null : { kind: 'ok', text: note }} />

      {/* Con una ficha abierta la lista sigue puesta, escondida, para volver a la misma página y el mismo filtro */}
      <div hidden={open !== null} className={open === null ? 'flex flex-col gap-4' : undefined}>
        {naming ? null : (
          <PeopleCounts
            directory={directory}
            opening={opening}
            filter={counted}
            onFilter={pickCount}
            onOpenPending={() => {
              setTool('pending');
            }}
            onToolsReady={setToolsReady}
            version={version}
          />
        )}

        <div ref={table} aria-busy={busy} className={busy ? 'opacity-60' : undefined}>
          <PeopleTable
            rows={rows}
            openId={preview?.userId ?? null}
            opensDrawer={!naming}
            suspended={query.filter === 'suspended'}
            onOpen={(person) => {
              // Quien viene a nombrar a alguien va directo a la ficha, donde están el rol y la comisión
              if (naming) openFile(person);
              else setPreview(person);
            }}
            toolbar={
              <>
                <form
                  noValidate
                  role="search"
                  onSubmit={submit}
                  className={cn(
                    'flex min-w-0 flex-1 basis-full flex-wrap items-center gap-2',
                    // Con los tres filtros el renglón es solo para buscar, y los botones van abajo
                    !detailed && 'sm:basis-104',
                  )}
                >
                  <TextField
                    labelHidden
                    label={text.search.label}
                    placeholder={text.search.label}
                    // Con los tres filtros, por debajo de xl el buscador va en su renglón y ellos tres en el siguiente
                    className={cn(
                      'min-w-0 flex-1 basis-full',
                      detailed ? 'xl:basis-56' : 'sm:basis-56',
                    )}
                    iconButton={<SearchSubmit label={text.search.button} />}
                    type="text"
                    inputMode="email"
                    autoComplete="off"
                    spellCheck={false}
                    value={draft}
                    onChange={(event) => {
                      setDraft(event.target.value);
                    }}
                  />
                  <SelectField
                    labelHidden
                    className={cn(
                      'min-w-0 flex-1',
                      detailed
                        ? 'basis-full sm:basis-40 xl:flex-none xl:basis-44'
                        : 'sm:flex-none sm:basis-44',
                    )}
                    label={detailed ? text.table.columns.role : text.search.filterLabel}
                    value={query.filter}
                    options={FILTERS.filter((value) => !detailed || value !== 'suspended').map(
                      (value) => ({ value, label: text.search.filters[value] }),
                    )}
                    onChange={(event) => {
                      pick(FILTERS.find((value) => value === event.target.value) ?? 'all');
                    }}
                  />
                  {detailed ? (
                    <SelectField
                      labelHidden
                      className="min-w-0 flex-1 max-[22rem]:basis-full sm:basis-40 xl:flex-none xl:basis-44"
                      label={more.column}
                      value={query.state ?? ''}
                      options={[
                        { value: '', label: more.states },
                        ...STATES.map((value) => ({ value, label: more.stateFilter[value] })),
                      ]}
                      onChange={(event) => {
                        setOpenId(null);
                        ask({
                          ...query,
                          state: STATES.find((value) => value === event.target.value) ?? null,
                          page: 0,
                        });
                      }}
                    />
                  ) : null}
                  {/* Si los cursos no se pudieron leer, el filtro no sale */}
                  {detailed && courseList.length > 0 ? (
                    <SelectField
                      labelHidden
                      className="min-w-0 flex-1 max-[22rem]:basis-full sm:basis-40 xl:flex-none xl:basis-52"
                      label={more.course}
                      value={query.subjectId}
                      options={[
                        { value: '', label: more.anyCourse },
                        ...courseList.map(({ id, title }) => ({ value: id, label: title })),
                      ]}
                      onChange={(event) => {
                        setOpenId(null);
                        ask({ ...query, subjectId: event.target.value, page: 0 });
                      }}
                    />
                  ) : null}
                </form>
                {/* Al nombrar a alguien no salen, para no estorbar a lo que se vino a hacer */}
                {naming ? null : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      aria-haspopup="dialog"
                      onClick={() => {
                        setTool('batch');
                      }}
                    >
                      <UserPlus aria-hidden className="size-4" />
                      {openingToolsText.batch.title}
                    </Button>
                    <Button asChild variant="ghost">
                      <Link to={panelsNav.paths.adminSettings}>{text.tools.invite}</Link>
                    </Button>
                  </div>
                )}
                {/* Quitar filtros va junto a la cuenta y no con los filtros, que se quedaban sin lugar para decir cuál está puesto */}
                <div className="flex flex-wrap items-center gap-x-1">
                  <p aria-live="polite" className="text-sm text-fg-muted tabular-nums">
                    {busy
                      ? text.search.searching
                      : state.status === 'ready'
                        ? text.search.count(total)
                        : ''}
                  </p>
                  {filtered ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="max-lg:min-h-touch"
                      onClick={() => {
                        setDraft('');
                        ask({ ...EVERYONE, size: query.size });
                      }}
                    >
                      {text.search.clear}
                    </Button>
                  ) : null}
                </div>
              </>
            }
            empty={
              state.status === 'loading' ? (
                <LoadingState label={text.search.searching} />
              ) : state.status === 'failed' ? (
                <RetryNotice
                  title={text.search.failed}
                  description={
                    // Con el servidor de antes el filtro de suspendidas no existe y la base contesta que no vale
                    query.filter === 'suspended' && state.reason === 'invalid'
                      ? text.search.suspendedUnavailable
                      : failureText(state.reason)
                  }
                  onRetry={reload}
                />
              ) : (
                <EmptyState
                  title={unfiltered ? text.search.none : more.noneFiltered}
                  description=""
                />
              )
            }
            footer={
              rows.length > 0 ? (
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
              ) : undefined
            }
          />
        </div>
      </div>

      {tool === 'pending' ? (
        <SideDrawer
          open
          onClose={() => {
            setTool(null);
          }}
          title={openingToolsText.pending.title}
          icon={LockKeyhole}
          closeLabel={text.tools.close}
        >
          <div className="flex flex-col gap-3">
            <PendingPasswords api={opening} />
          </div>
        </SideDrawer>
      ) : null}

      {tool === 'batch' ? (
        <SideDrawer
          open
          onClose={() => {
            setTool(null);
          }}
          title={openingToolsText.batch.title}
          hint={openingToolsText.batch.summary}
          icon={UsersRound}
          closeLabel={text.tools.close}
        >
          <div className="flex flex-col gap-3">
            <BatchAccess api={opening} courses={courses} available={toolsReady} onGiven={changed} />
          </div>
        </SideDrawer>
      ) : null}

      {preview ? (
        <PersonDrawer
          key={preview.userId}
          person={preview}
          opening={opening}
          callerRole={callerRole}
          onGive={() => {
            toFile.current = true;
            setNote(null);
            setGiving(preview);
            setPreview(null);
          }}
          onOpenFile={() => {
            toFile.current = true;
            openFile(preview);
          }}
          onClose={() => {
            setPreview(null);
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // Hacia la ficha, el foco ya lo tomó su título
            if (toFile.current) toFile.current = false;
            else focusName(preview.userId);
          }}
        />
      ) : null}

      {giving ? (
        <GiveAccessDrawer
          api={courses}
          student={{ userId: giving.userId, alias: personName(giving) }}
          onClose={() => {
            setGiving(null);
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            focusName(giving.userId);
          }}
          onGiven={(done) => {
            setNote(done.text);
            changed();
          }}
        />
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
          callerRole={callerRole}
          isSelf={open.userId === (caller?.authId ?? null)}
          fileFirst={target?.instructorFile === true && open.userId === wanted?.userId}
          onChanged={changed}
          onPersonChanged={(person, done) => {
            setNote(done);
            setKept(person);
          }}
          onDeleted={(done) => {
            // La ficha se cierra, porque esa persona ya no existe, y la tabla se lee otra vez sin ella
            setOpenId(null);
            setKept(null);
            setNote(done);
            changed();
          }}
          onClose={close}
        />
      ) : null}
    </div>
  );
}
