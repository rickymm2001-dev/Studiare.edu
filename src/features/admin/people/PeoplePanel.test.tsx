// @vitest-environment jsdom
// Personas, un panel de Administración. La lista completa al llegar, buscar, filtrar por rol y pasar de página, abrir a
// alguien en su renglón, rol con confirmación, lo que el motor no permite, sus cursos, alta y baja de promotor, su
// dispositivo, bitácora y errores en palabras
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type {
  PeopleApi,
  PeopleResult,
  Person,
  PersonLogEntry,
  PersonStanding,
} from '@/data/admin/people/peopleApi';
import type { PromoterView } from '@/data/attribution/attribution';
import { USERS_PAGE_SIZE } from '@/data/cloud/adminUsers';
import { t } from '@/i18n/es-MX';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText } from '@/i18n/lanes/people';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { fakeApi, ok as coursesOk } from '../courseAdminFakeApi';
import { namingState, type Naming } from './naming';
import { PeoplePanel } from './PeoplePanel';

const flags = vi.hoisted(() => ({ mfa: true }));
vi.mock('@/config/featureFlags', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const real = actual.isFeatureEnabled as (flag: string) => boolean;
  return {
    ...actual,
    isFeatureEnabled: (flag: string) => (flag === 'requireMfa' ? flags.mfa : real(flag)),
  };
});

const calls = vi.hoisted(() => ({ release: vi.fn(), resetMfa: vi.fn() }));
vi.mock('../accountCalls', () => ({ releaseDeviceOf: calls.release, resetMfaOf: calls.resetMfa }));

const text = peopleLaneText;
const account = t.accounts.admin;
const access = panelsLaneText.courseAdmin.access;
const ME = 'a1111111-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const LUCIA = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

const person = (patch: Partial<Person> = {}): Person => ({
  id: LUCIA,
  alias: 'Alumna Prueba',
  email: 'alumna@ejemplo.mx',
  role: 'student',
  plan: 'free',
  createdAt: '2026-11-01T10:00:00Z',
  ...patch,
});

const promoterRow = (patch: Partial<PromoterView> = {}): PromoterView => ({
  userId: LUCIA,
  alias: 'Alumna Prueba',
  email: 'alumna@ejemplo.mx',
  directPct: 20,
  secondPct: 10,
  since: '2026-12-01T00:00:00Z',
  revokedAt: null,
  students: 3,
  ...patch,
});

const ok = <T,>(value: T): PeopleResult<T> => ({ ok: true, value });

function makeApi(
  options: {
    people?: Person[];
    total?: number;
    standing?: PersonStanding;
    log?: PeopleResult<PersonLogEntry[]>;
  } = {},
) {
  const api = {
    search: vi.fn(() =>
      Promise.resolve(
        ok({
          people: options.people ?? [person()],
          total: options.total ?? (options.people ?? [person()]).length,
        }),
      ),
    ),
    standing: vi.fn(() =>
      Promise.resolve(ok(options.standing ?? { subjectCount: null, promoter: null })),
    ),
    log: vi.fn(() => Promise.resolve(options.log ?? ok<PersonLogEntry[]>([]))),
    setRole: vi.fn(() => Promise.resolve(ok(true as const))),
    setInstructor: vi.fn(() => Promise.resolve(ok(true as const))),
    savePromoter: vi.fn(() => Promise.resolve(ok(true as const))),
    revokePromoter: vi.fn(() => Promise.resolve(ok(true))),
  };
  return api satisfies PeopleApi;
}

const asCaller = (role: 'admin' | 'owner') => {
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId: ME, email: 'yo@ejemplo.mx', role, alias: null },
    },
  });
};

beforeEach(() => {
  flags.mfa = true;
  asCaller('admin');
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useCloud.setState({ state: { status: 'off' } });
});

const openButton = () =>
  screen.findByRole('button', { name: text.search.openLabel('Alumna Prueba') });

async function open(api: PeopleApi, courses = fakeApi()) {
  const user = userEvent.setup();
  render(<PeoplePanel api={api} courses={courses} />, { wrapper: MemoryRouter });
  await user.click(await openButton());
  await screen.findByRole('heading', { name: 'Alumna Prueba' });
  // La tarjeta lee su estado antes de ofrecer el rol y el alta
  await screen.findByText(text.role.legend, { selector: 'summary span' });
  return user;
}

/** Un renglón plegable de la tarjeta, por su título */
const fold = (title: string) => {
  const details = screen.getByText(title, { selector: 'summary span' }).closest('details');
  if (!details) throw new Error(`No hay un renglón plegable con el título ${title}`);
  return details;
};

async function unfold(user: ReturnType<typeof userEvent.setup>, title: string) {
  const details = fold(title);
  expect(details).not.toHaveAttribute('open');
  await user.click(screen.getByText(title, { selector: 'summary span' }));
  expect(details).toHaveAttribute('open');
  return details;
}

describe('PeoplePanel. Nombrar a alguien desde otro panel', () => {
  const arrive = (naming: Naming, api: PeopleApi) =>
    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/admin', hash: '#personas', state: namingState(naming) }]}
      >
        <PeoplePanel api={api} courses={fakeApi()} />
      </MemoryRouter>,
    );

  it('para un instructor dice qué sigue, y la persona abre con ese rol ya elegido', async () => {
    const api = makeApi();
    const user = userEvent.setup();
    arrive('instructor', api);
    expect(screen.getByText(text.naming.hint.instructor)).toBeVisible();
    expect(screen.getByRole('link', { name: text.naming.back.instructor })).toHaveAttribute(
      'href',
      panelsNav.paths.adminCourses,
    );
    await user.click(await openButton());
    await screen.findByText(text.role.legend, { selector: 'summary span' });
    expect(fold(text.role.legend)).toHaveAttribute('open');
    expect(fold(text.promoter.legend)).not.toHaveAttribute('open');
    expect(screen.getByRole('radio', { name: /Instructor/ })).toBeChecked();
    // Elegido no es guardado
    expect(api.setInstructor).not.toHaveBeenCalled();
  });

  it('para un promotor abre esa parte y deja el rol como estaba', async () => {
    const user = userEvent.setup();
    arrive('promoter', makeApi());
    expect(screen.getByRole('link', { name: text.naming.back.promoter })).toHaveAttribute(
      'href',
      panelsNav.paths.adminCommissions,
    );
    await user.click(await openButton());
    await screen.findByText(text.promoter.legend, { selector: 'summary span' });
    expect(fold(text.promoter.legend)).toHaveAttribute('open');
    expect(fold(text.role.legend)).not.toHaveAttribute('open');
  });

  it('sin venir de ahí no sale nada de eso', async () => {
    render(<PeoplePanel api={makeApi()} courses={fakeApi()} />, { wrapper: MemoryRouter });
    await openButton();
    expect(screen.queryByText(text.naming.hint.instructor)).not.toBeInTheDocument();
    expect(screen.queryByText(text.naming.hint.promoter)).not.toBeInTheDocument();
  });
});

describe('PeoplePanel. La lista', () => {
  it('al llegar ya trae a todas las personas, sin ids y sin un título propio', async () => {
    const api = makeApi();
    render(<PeoplePanel api={api} courses={fakeApi()} />, { wrapper: MemoryRouter });
    const list = await screen.findByRole('list', { name: text.search.resultsLabel });
    expect(api.search).toHaveBeenCalledTimes(1);
    expect(api.search).toHaveBeenCalledWith('', null, 0);
    expect(within(list).getByText('Alumna Prueba')).toBeInTheDocument();
    expect(within(list).getByText('alumna@ejemplo.mx')).toBeInTheDocument();
    expect(within(list).getByText(text.roleName('student'))).toBeInTheDocument();
    expect(screen.getByText(text.search.count(1))).toBeInTheDocument();
    expect(screen.queryByText(LUCIA)).not.toBeInTheDocument();
    // El título lo pone el panel del tablero
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('busca con Enter, y con la caja vacía vuelve a la lista completa', async () => {
    const api = makeApi();
    const user = userEvent.setup();
    render(<PeoplePanel api={api} courses={fakeApi()} />, { wrapper: MemoryRouter });
    await openButton();
    const box = screen.getByLabelText(text.search.label);
    await user.type(box, 'alumna@{Enter}');
    expect(api.search).toHaveBeenLastCalledWith('alumna@', null, 0);
    await openButton();
    await user.clear(box);
    await user.type(box, '{Enter}');
    expect(api.search).toHaveBeenLastCalledWith('', null, 0);
    expect(screen.queryByText(text.search.tooShort)).not.toBeInTheDocument();
  });

  it('pide al menos tres letras antes de buscar', async () => {
    const api = makeApi();
    const user = userEvent.setup();
    render(<PeoplePanel api={api} courses={fakeApi()} />, { wrapper: MemoryRouter });
    await openButton();
    await user.type(screen.getByLabelText(text.search.label), 'al');
    await user.click(screen.getByRole('button', { name: text.search.button }));
    expect(await screen.findByText(text.search.tooShort)).toBeInTheDocument();
    // Solo la lectura del principio, y la lista que ya estaba sigue a la vista
    expect(api.search).toHaveBeenCalledTimes(1);
    expect(await openButton()).toBeInTheDocument();
  });

  it('el filtro de rol pide solo ese rol con lo que ya se buscó, y en pregrado no ofrece Médico', async () => {
    const api = makeApi();
    const user = userEvent.setup();
    render(<PeoplePanel api={api} courses={fakeApi()} />, { wrapper: MemoryRouter });
    await openButton();
    const filter = screen.getByLabelText(text.search.roleLabel);
    expect(
      within(filter)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      text.search.allRoles,
      text.rolePlural('student'),
      text.rolePlural('instructor'),
      text.rolePlural('admin'),
      text.rolePlural('owner'),
    ]);
    await user.type(screen.getByLabelText(text.search.label), 'alumna@{Enter}');
    await openButton();
    await user.selectOptions(filter, 'instructor');
    expect(api.search).toHaveBeenLastCalledWith('alumna@', 'instructor', 0);
    await openButton();
    await user.selectOptions(filter, '');
    expect(api.search).toHaveBeenLastCalledWith('alumna@', null, 0);
  });

  it('con más de una página ofrece Siguiente, y filtrar regresa a la primera', async () => {
    const pager = panelsLaneText.courseAdmin;
    const api = makeApi({ total: USERS_PAGE_SIZE * 2 });
    const user = userEvent.setup();
    render(<PeoplePanel api={api} courses={fakeApi()} />, { wrapper: MemoryRouter });
    expect(await screen.findByText(text.search.count(USERS_PAGE_SIZE * 2))).toBeInTheDocument();
    expect(screen.getByText(pager.pageOf(1, 2))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: pager.next }));
    expect(api.search).toHaveBeenLastCalledWith('', null, 1);
    expect(await screen.findByText(pager.pageOf(2, 2))).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(text.search.roleLabel), 'student');
    expect(api.search).toHaveBeenLastCalledWith('', 'student', 0);
    expect(await screen.findByText(pager.pageOf(1, 2))).toBeInTheDocument();
  });

  it('sin resultados lo dice, y un error trae Reintentar', async () => {
    const api = makeApi({ people: [] });
    const user = userEvent.setup();
    render(<PeoplePanel api={api} courses={fakeApi()} />, { wrapper: MemoryRouter });
    expect(await screen.findByText(text.search.none)).toBeInTheDocument();

    api.search.mockResolvedValueOnce({ ok: false, reason: 'network' });
    await user.type(screen.getByLabelText(text.search.label), 'nadie@x.mx');
    await user.click(screen.getByRole('button', { name: text.search.button }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.search.failed);
    await user.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.search.none)).toBeInTheDocument();
    // Reintentar repite la misma búsqueda
    expect(api.search).toHaveBeenLastCalledWith('nadie@x.mx', null, 0);
  });

  it('al abrir a alguien su tarjeta toma el lugar de su renglón, con sus datos y el foco', async () => {
    const other = person({
      id: 'b2222222-5b7a-4a52-9d1e-0a1b2c3d4e5f',
      alias: 'Alumno de Prueba Dos',
      email: 'dos@ejemplo.mx',
    });
    await open(makeApi({ people: [person(), other] }));
    expect(screen.getByRole('heading', { name: 'Alumna Prueba' })).toHaveFocus();
    const list = screen.getByRole('list', { name: text.search.resultsLabel });
    expect(within(list).getAllByText('alumna@ejemplo.mx')).toHaveLength(1);
    expect(
      screen.queryByRole('button', { name: text.search.openLabel('Alumna Prueba') }),
    ).not.toBeInTheDocument();
    // Los demás renglones siguen en la lista
    expect(
      screen.getByRole('button', { name: text.search.openLabel('Alumno de Prueba Dos') }),
    ).toBeInTheDocument();
  });

  it('Cerrar regresa el renglón y el foco al botón que abrió la tarjeta', async () => {
    const user = await open(makeApi());
    await user.click(screen.getByRole('button', { name: text.card.closeLabel('Alumna Prueba') }));
    expect(screen.queryByRole('heading', { name: 'Alumna Prueba' })).not.toBeInTheDocument();
    const button = await openButton();
    await waitFor(() => {
      expect(button).toHaveFocus();
    });
  });

  it('la tarjeta enseña lo que vale hoy cada cosa y abre cada renglón al pedirlo', async () => {
    const user = await open(makeApi());
    expect(fold(text.role.legend)).toHaveTextContent(text.roleName('student'));
    expect(fold(text.card.access)).toHaveTextContent(text.card.accessHint);
    expect(fold(text.promoter.legend)).toHaveTextContent(text.promoter.off);
    expect(fold(text.card.device)).toHaveTextContent(text.card.deviceHint);
    const role = await unfold(user, text.role.legend);
    expect(within(role).getByRole('group', { name: text.role.legend })).toBeVisible();
    expect(within(role).getByRole('radio', { name: /Alumno/ })).toBeChecked();
    const promoter = await unfold(user, text.promoter.legend);
    expect(within(promoter).getByRole('group', { name: text.promoter.legend })).toBeVisible();
  });
});

describe('PeoplePanel. Cursos y dispositivo', () => {
  it('los cursos se leen hasta abrir su renglón, y son los de esa persona', async () => {
    const courses = fakeApi({
      listUserAccess: () =>
        Promise.resolve(
          coursesOk([
            {
              id: 'c3333333-5b7a-4a52-9d1e-0a1b2c3d4e5f',
              scope: 'subject',
              title: 'Curso de prueba',
              source: 'manual',
              state: 'active',
              startsAt: '2026-11-01T10:00:00Z',
              endsAt: '2027-11-01T10:00:00Z',
              createdAt: '2026-11-01T10:00:00Z',
              note: null,
              revokedAt: null,
              revokeReason: null,
            },
          ]),
        ),
    });
    const user = await open(makeApi(), courses);
    expect(courses.listUserAccess).not.toHaveBeenCalled();
    const section = await unfold(user, text.card.access);
    expect(await within(section).findByText(/Curso de prueba/)).toBeInTheDocument();
    expect(courses.listUserAccess).toHaveBeenCalledWith(LUCIA);
    expect(within(section).getByRole('region', { name: access.giveTitle })).toBeInTheDocument();
  });

  it('libera el dispositivo con confirmación, dice qué pasó y relee la bitácora', async () => {
    calls.release.mockResolvedValue(account.device.released('Alumna Prueba'));
    const api = makeApi();
    const user = await open(api);
    const section = await unfold(user, text.card.device);
    const label = account.device.releaseLabel('Alumna Prueba');
    await user.click(within(section).getByRole('button', { name: label }));
    const confirm = within(section).getByRole('group', { name: label });
    expect(within(confirm).getByText(account.device.confirm('Alumna Prueba'))).toBeVisible();
    expect(calls.release).not.toHaveBeenCalled();
    const logCalls = api.log.mock.calls.length;
    await user.click(within(confirm).getByRole('button', { name: account.confirm }));
    expect(
      await within(section).findByText(account.device.released('Alumna Prueba')),
    ).toHaveAttribute('role', 'status');
    expect(calls.release).toHaveBeenCalledWith(expect.objectContaining({ id: LUCIA }));
    await waitFor(() => {
      expect(api.log.mock.calls.length).toBeGreaterThan(logCalls);
    });
    // Un admin no restablece el segundo factor de nadie
    expect(
      screen.queryByRole('button', { name: account.mfaReset.label('Alumna Prueba') }),
    ).not.toBeInTheDocument();
  });

  it('el dueño restablece el segundo factor de alguien del equipo', async () => {
    asCaller('owner');
    calls.resetMfa.mockResolvedValue(account.mfaReset.done('Alumna Prueba'));
    const user = await open(makeApi({ people: [person({ role: 'admin' })] }));
    const section = await unfold(user, text.card.device);
    await user.click(
      within(section).getByRole('button', { name: account.mfaReset.label('Alumna Prueba') }),
    );
    expect(calls.resetMfa).not.toHaveBeenCalled();
    await user.click(within(section).getByRole('button', { name: account.confirm }));
    expect(await within(section).findByText(account.mfaReset.done('Alumna Prueba'))).toBeVisible();
    expect(calls.resetMfa).toHaveBeenCalledWith(expect.objectContaining({ id: LUCIA }));
  });

  it('en la propia cuenta no sale el renglón del dispositivo', async () => {
    await open(makeApi({ people: [person({ id: ME, role: 'admin' })] }));
    expect(
      screen.queryByText(text.card.device, { selector: 'summary span' }),
    ).not.toBeInTheDocument();
  });
});

describe('PeoplePanel. Rol', () => {
  it('cambiar a instructor pide confirmación con el efecto y llama a la función del instructor', async () => {
    const api = makeApi();
    const user = await open(api);
    await unfold(user, text.role.legend);
    await user.click(screen.getByRole('radio', { name: /Instructor/ }));
    expect(screen.getByText(text.role.twoStep)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: text.role.saveLabel('Alumna Prueba') }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      text.role.confirmBody(
        'Alumna Prueba',
        text.roleName('student'),
        text.roleName('instructor'),
        text.role.effects.instructor,
      ),
    );
    expect(api.setInstructor).not.toHaveBeenCalled();
    const logCalls = api.log.mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: text.role.confirm }));
    await waitFor(() => {
      expect(api.setInstructor).toHaveBeenCalledWith(LUCIA, true);
    });
    expect(api.setRole).not.toHaveBeenCalled();
    expect(
      await screen.findByText(text.role.changed('Alumna Prueba', 'Instructor')),
    ).toBeInTheDocument();
    // La tarjeta y la bitácora se refrescan
    await waitFor(() => {
      expect(api.log.mock.calls.length).toBeGreaterThan(logCalls);
    });
    expect(api.standing.mock.calls.length).toBeGreaterThan(1);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Instructor/ })).toBeChecked();
  });

  it('el aviso de dos pasos solo sale con la bandera prendida', async () => {
    flags.mfa = false;
    const user = await open(makeApi());
    await unfold(user, text.role.legend);
    await user.click(screen.getByRole('radio', { name: /Instructor/ }));
    expect(screen.queryByText(text.role.twoStep)).not.toBeInTheDocument();
  });

  it('el dueño nombra administradores con set_user_role y la frase del efecto', async () => {
    asCaller('owner');
    const api = makeApi();
    const user = await open(api);
    await unfold(user, text.role.legend);
    await user.click(screen.getByRole('radio', { name: /Administrador/ }));
    await user.click(screen.getByRole('button', { name: text.role.saveLabel('Alumna Prueba') }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'Un administrador ve compras, precios y datos de todos los alumnos.',
    );
    await user.click(screen.getByRole('button', { name: text.role.confirm }));
    await waitFor(() => {
      expect(api.setRole).toHaveBeenCalledWith(LUCIA, 'admin');
    });
  });

  it('un admin no ofrece Administrador y explica por qué', async () => {
    const api = makeApi();
    const user = await open(api);
    await unfold(user, text.role.legend);
    const radio = screen.getByRole('radio', { name: /Administrador/ });
    expect(radio).toBeDisabled();
    expect(radio).toHaveAccessibleDescription(
      expect.stringContaining(text.role.denied.only_owner_manages_admins),
    );
    await user.click(radio);
    expect(
      screen.queryByRole('button', { name: text.role.saveLabel('Alumna Prueba') }),
    ).not.toBeInTheDocument();
    expect(api.setRole).not.toHaveBeenCalled();
  });

  it('no cambia su propio rol', async () => {
    const api = makeApi({ people: [person({ id: ME, role: 'admin' })] });
    const user = await open(api);
    await unfold(user, text.role.legend);
    expect(screen.getByRole('radio', { name: /Alumno/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Alumno/ })).toHaveAccessibleDescription(
      expect.stringContaining(text.role.denied.self),
    );
    expect(screen.getByText(new RegExp(text.card.you))).toBeInTheDocument();
  });

  it('un instructor con cursos dice cuántos tiene y no se mueve', async () => {
    const api = makeApi({
      people: [person({ role: 'instructor' })],
      standing: { subjectCount: 2, promoter: null },
    });
    const user = await open(api);
    await unfold(user, text.role.legend);
    expect(screen.getByRole('radio', { name: /Alumno/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Instructor/ })).toHaveAccessibleDescription(
      expect.stringContaining(text.role.subjects(2)),
    );
    // Y en lo que no se puede elegir dice qué hacer primero
    expect(screen.getByRole('radio', { name: /Alumno/ })).toHaveAccessibleDescription(
      expect.stringContaining(text.role.keepSubjects(2)),
    );
  });

  it('un rechazo del servidor sale en palabras y la confirmación sigue abierta', async () => {
    const api = makeApi({
      people: [person({ role: 'instructor' })],
      standing: { subjectCount: 0, promoter: null },
    });
    api.setInstructor.mockResolvedValueOnce({ ok: false, reason: 'instructor_has_subjects' });
    const user = await open(api);
    await unfold(user, text.role.legend);
    await user.click(screen.getByRole('radio', { name: /Alumno/ }));
    await user.click(screen.getByRole('button', { name: text.role.saveLabel('Alumna Prueba') }));
    await user.click(screen.getByRole('button', { name: text.role.confirm }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.failures.instructorHasSubjects);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.queryByText(/42501|22023/)).not.toBeInTheDocument();
  });

  it('Cancelar cierra la confirmación y devuelve el foco al botón', async () => {
    const api = makeApi();
    const user = await open(api);
    await unfold(user, text.role.legend);
    await user.click(screen.getByRole('radio', { name: /Instructor/ }));
    await user.click(screen.getByRole('button', { name: text.role.saveLabel('Alumna Prueba') }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: text.role.saveLabel('Alumna Prueba') }),
      ).toHaveFocus();
    });
    expect(api.setInstructor).not.toHaveBeenCalled();
  });
});

describe('PeoplePanel. Promotor', () => {
  it('valida las tasas como el servidor y da de alta con motivo', async () => {
    const api = makeApi();
    const user = await open(api);
    await unfold(user, text.promoter.legend);
    await user.click(screen.getByRole('switch', { name: new RegExp(text.promoter.switchLabel) }));
    const direct = screen.getByLabelText(text.promoter.directLabel);
    const second = screen.getByLabelText(text.promoter.secondLabel);
    const add = screen.getByRole('button', { name: text.promoter.addLabel('Alumna Prueba') });

    await user.type(direct, '31');
    expect(screen.getByText(text.promoter.directRange)).toBeInTheDocument();
    expect(add).toBeDisabled();
    await user.clear(direct);
    await user.type(direct, '10');
    await user.type(second, '15');
    expect(screen.getByText(text.promoter.secondAboveDirect)).toBeInTheDocument();
    expect(add).toBeDisabled();
    await user.clear(second);
    await user.type(second, '5');
    expect(add).toBeEnabled();

    await user.click(add);
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('10 % directo y 5 % segundo nivel');
    await user.type(within(dialog).getByLabelText(text.promoter.reasonLabel), 'Trae a su grupo');
    await user.click(within(dialog).getByRole('button', { name: text.promoter.addConfirm }));
    await waitFor(() => {
      expect(api.savePromoter).toHaveBeenCalledWith(LUCIA, {
        directPct: 10,
        secondPct: 5,
        note: 'Trae a su grupo',
      });
    });
    expect(await screen.findByText(text.promoter.added('Alumna Prueba'))).toBeInTheDocument();
  });

  it('no deja darse de alta a uno mismo y lo avisa antes', async () => {
    const api = makeApi({ people: [person({ id: ME, role: 'admin' })] });
    const user = await open(api);
    await unfold(user, text.promoter.legend);
    expect(
      screen.getByRole('switch', { name: new RegExp(text.promoter.switchLabel) }),
    ).toBeDisabled();
    expect(screen.getByText(text.promoter.self)).toBeInTheDocument();
    expect(api.savePromoter).not.toHaveBeenCalled();
  });

  it('muestra tasas y alumnos invitados y edita las tasas', async () => {
    const api = makeApi({ standing: { subjectCount: null, promoter: promoterRow() } });
    const user = await open(api);
    await unfold(user, text.promoter.legend);
    expect(
      screen.getByRole('switch', { name: new RegExp(text.promoter.switchLabel) }),
    ).toBeChecked();
    expect(screen.getByText('20 % directo y 10 % segundo nivel')).toBeInTheDocument();
    expect(screen.getByText('3 alumnos invitados.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: text.promoter.editRates }));
    const direct = screen.getByLabelText(text.promoter.directLabel);
    expect(direct).toHaveValue('20');
    await user.clear(direct);
    await user.type(direct, '15');
    await user.click(screen.getByRole('button', { name: text.promoter.saveRates }));
    await user.click(screen.getByRole('button', { name: text.promoter.ratesConfirm }));
    await waitFor(() => {
      expect(api.savePromoter).toHaveBeenCalledWith(LUCIA, {
        directPct: 15,
        secondPct: 10,
        note: null,
      });
    });
  });

  it('la baja explica el efecto, pide motivo y llama a revocar', async () => {
    const api = makeApi({ standing: { subjectCount: null, promoter: promoterRow() } });
    const user = await open(api);
    await unfold(user, text.promoter.legend);
    await user.click(screen.getByRole('switch', { name: new RegExp(text.promoter.switchLabel) }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      'Deja de ganar comisión por compras nuevas. Lo ya ganado se le sigue pagando.',
    );
    await user.type(within(dialog).getByLabelText(text.promoter.reasonLabel), 'Ya no invita');
    await user.click(within(dialog).getByRole('button', { name: text.promoter.revokeConfirm }));
    await waitFor(() => {
      expect(api.revokePromoter).toHaveBeenCalledWith(LUCIA, 'Ya no invita');
    });
    expect(await screen.findByText(text.promoter.revoked('Alumna Prueba'))).toBeInTheDocument();
  });

  it('la baja exige el motivo, de 3 a 300 letras', async () => {
    const api = makeApi({ standing: { subjectCount: null, promoter: promoterRow() } });
    const user = await open(api);
    await unfold(user, text.promoter.legend);
    await user.click(screen.getByRole('switch', { name: new RegExp(text.promoter.switchLabel) }));
    await user.click(screen.getByRole('button', { name: text.promoter.revokeConfirm }));
    expect(await screen.findByText(text.promoter.reasonNeeded)).toBeInTheDocument();
    expect(api.revokePromoter).not.toHaveBeenCalled();
  });

  it('un invalid al guardar tasas dice qué revisar', async () => {
    const api = makeApi();
    api.savePromoter.mockResolvedValueOnce({ ok: false, reason: 'invalid' });
    const user = await open(api);
    await unfold(user, text.promoter.legend);
    await user.click(screen.getByRole('switch', { name: new RegExp(text.promoter.switchLabel) }));
    await user.click(screen.getByRole('button', { name: text.promoter.addLabel('Alumna Prueba') }));
    await user.click(screen.getByRole('button', { name: text.promoter.addConfirm }));
    expect(await screen.findByText(text.promoter.badRates)).toBeInTheDocument();
  });
});

describe('PeoplePanel. Bitácora', () => {
  const entries: PersonLogEntry[] = [
    {
      at: '2026-12-10T20:30:00Z',
      source: 'role',
      action: 'role_changed',
      actorAlias: 'Ricardo',
      detail: { old_role: 'student', new_role: 'instructor' },
      note: null,
    },
    {
      at: '2026-12-09T20:30:00Z',
      source: 'promoter',
      action: 'add',
      actorAlias: 'Paco',
      detail: { direct_pct: 20, second_pct: 10 },
      note: 'por su canal',
    },
  ];

  it('pinta frases legibles con el motivo entre comillas', async () => {
    const user = await open(makeApi({ log: ok(entries) }));
    await unfold(user, text.log.title);
    const list = await screen.findByRole('list', { name: text.log.title });
    expect(
      within(list).getByText('Ricardo cambió el rol de Alumno a Instructor'),
    ).toBeInTheDocument();
    expect(
      within(list).getByText(
        'Paco dio de alta a esta cuenta como promotor, 20 % directo y 10 % segundo nivel',
      ),
    ).toBeInTheDocument();
    expect(within(list).getByText('“por su canal”')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.log.more })).not.toBeInTheDocument();
  });

  it('Ver más pide más renglones cuando la página venía llena', async () => {
    const base = entries[0] as PersonLogEntry;
    const full = Array.from({ length: 50 }, (_, index) => ({
      ...base,
      at: `2026-11-${String((index % 28) + 1).padStart(2, '0')}T10:00:00Z`,
    }));
    const api = makeApi({ log: ok(full) });
    const user = await open(api);
    await unfold(user, text.log.title);
    await user.click(await screen.findByRole('button', { name: text.log.more }));
    await waitFor(() => {
      expect(api.log).toHaveBeenLastCalledWith(LUCIA, 100);
    });
  });

  it('sin la función del servidor dice que estará disponible y lo demás funciona', async () => {
    const api = makeApi({ log: { ok: false, reason: 'log_missing' } });
    const user = await open(api);
    await unfold(user, text.log.title);
    expect(await screen.findByText(text.log.unavailable)).toBeInTheDocument();
    await unfold(user, text.role.legend);
    await user.click(screen.getByRole('radio', { name: /Instructor/ }));
    expect(
      screen.getByRole('button', { name: text.role.saveLabel('Alumna Prueba') }),
    ).toBeEnabled();
  });

  it('un fallo de red en la bitácora se avisa con Reintentar', async () => {
    const api = makeApi({ log: { ok: false, reason: 'network' } });
    const user = await open(api);
    await unfold(user, text.log.title);
    expect(await screen.findByText(/No pudimos cargar la bitácora/)).toBeInTheDocument();
    api.log.mockResolvedValueOnce(ok([]));
    const retries = screen.getAllByRole('button', { name: 'Reintentar' });
    await user.click(retries[retries.length - 1] as HTMLElement);
    expect(await screen.findByText(text.log.empty)).toBeInTheDocument();
  });
});

describe('PeoplePanel. Errores en palabras', () => {
  it('un permiso o una sesión que falló no se disfraza de problema de conexión', async () => {
    const api = makeApi();
    api.search.mockResolvedValueOnce({ ok: false, reason: 'not_admin' });
    render(<PeoplePanel api={api} courses={fakeApi()} />, { wrapper: MemoryRouter });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.failures.not_admin);
    expect(alert).not.toHaveTextContent('conexión');
  });

  it('la tarjeta y la bitácora dicen la razón real, y la tarjeta se reintenta', async () => {
    const api = makeApi({ log: { ok: false, reason: 'no_session' } });
    api.standing.mockResolvedValueOnce({ ok: false, reason: 'not_admin' });
    const user = userEvent.setup();
    render(<PeoplePanel api={api} courses={fakeApi()} />, { wrapper: MemoryRouter });
    await user.click(await openButton());
    const failed = (await screen.findByText(text.card.failedTitle)).closest<HTMLElement>(
      '[role="alert"]',
    );
    expect(failed).toHaveTextContent(text.failures.not_admin);
    // Sin saber cómo está la persona no se ofrece cambiarle nada
    expect(
      screen.queryByText(text.role.legend, { selector: 'summary span' }),
    ).not.toBeInTheDocument();
    await unfold(user, text.log.title);
    expect(await screen.findByText(text.log.failed(text.failures.no_session))).toBeInTheDocument();
    await user.click(within(failed as HTMLElement).getByRole('button', { name: text.retry }));
    expect(
      await screen.findByText(text.role.legend, { selector: 'summary span' }),
    ).toBeInTheDocument();
  });
});
