// @vitest-environment jsdom
// Pantalla Personas del administrador. Buscar y abrir, rol con confirmación, lo que el motor no permite, alta y baja de
// promotor, bitácora y errores en palabras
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
import { peopleLaneText } from '@/i18n/lanes/people';
import { PeopleScreen } from './PeopleScreen';

const flags = vi.hoisted(() => ({ mfa: true }));
vi.mock('@/config/featureFlags', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const real = actual.isFeatureEnabled as (flag: string) => boolean;
  return {
    ...actual,
    isFeatureEnabled: (flag: string) => (flag === 'requireMfa' ? flags.mfa : real(flag)),
  };
});

const text = peopleLaneText;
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
    standing?: PersonStanding;
    log?: PeopleResult<PersonLogEntry[]>;
  } = {},
) {
  const api = {
    search: vi.fn(() =>
      Promise.resolve(
        ok({ people: options.people ?? [person()], total: (options.people ?? [person()]).length }),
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
});
afterEach(() => {
  cleanup();
  useCloud.setState({ state: { status: 'off' } });
});

async function open(api: PeopleApi, query = 'alumna@') {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <PeopleScreen api={api} />
    </MemoryRouter>,
  );
  await user.type(screen.getByLabelText(text.search.label), query);
  await user.click(screen.getByRole('button', { name: text.search.button }));
  await user.click(
    await screen.findByRole('button', { name: text.search.openLabel('Alumna Prueba') }),
  );
  await screen.findByRole('heading', { level: 2, name: 'Alumna Prueba' });
  // La tarjeta lee su estado antes de ofrecer el rol y el alta
  await screen.findByRole('group', { name: text.role.legend });
  return user;
}

describe('PeopleScreen. Buscar', () => {
  it('muestra la guía al inicio y busca con Enter, sin código ni id en los resultados', async () => {
    const api = makeApi();
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PeopleScreen api={api} />
      </MemoryRouter>,
    );
    expect(screen.getByText(text.search.guide)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: text.title })).toBeInTheDocument();
    expect(screen.getByText(text.description)).toBeInTheDocument();
    await user.type(screen.getByLabelText(text.search.label), 'alumna@{Enter}');
    const list = await screen.findByRole('list', { name: text.search.resultsLabel });
    expect(api.search).toHaveBeenCalledWith('alumna@');
    expect(within(list).getByText('Alumna Prueba')).toBeInTheDocument();
    expect(within(list).getByText('alumna@ejemplo.mx')).toBeInTheDocument();
    expect(within(list).getByText('Alumno')).toBeInTheDocument();
    expect(screen.queryByText(LUCIA)).not.toBeInTheDocument();
  });

  it('pide al menos tres letras antes de buscar', async () => {
    const api = makeApi();
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PeopleScreen api={api} />
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText(text.search.label), 'al');
    await user.click(screen.getByRole('button', { name: text.search.button }));
    expect(await screen.findByText(text.search.tooShort)).toBeInTheDocument();
    expect(api.search).not.toHaveBeenCalled();
  });

  it('sin resultados lo dice, y un error trae Reintentar', async () => {
    const api = makeApi({ people: [] });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PeopleScreen api={api} />
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText(text.search.label), 'nadie@x.mx');
    await user.click(screen.getByRole('button', { name: text.search.button }));
    expect(await screen.findByText(text.search.none)).toBeInTheDocument();

    api.search.mockResolvedValueOnce({ ok: false, reason: 'network' });
    await user.click(screen.getByRole('button', { name: text.search.button }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.search.failed);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(text.search.none)).toBeInTheDocument();
  });

  it('al elegir a alguien se abre su tarjeta con sus datos y el foco', async () => {
    await open(makeApi());
    expect(screen.getByRole('heading', { level: 2, name: 'Alumna Prueba' })).toHaveFocus();
    expect(screen.getAllByText('alumna@ejemplo.mx').length).toBeGreaterThan(0);
    expect(screen.getByRole('group', { name: text.role.legend })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: text.promoter.legend })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Alumno/ })).toBeChecked();
  });
});

describe('PeopleScreen. Rol', () => {
  it('cambiar a instructor pide confirmación con el efecto y llama a la función del instructor', async () => {
    const api = makeApi();
    const user = await open(api);
    await user.click(screen.getByRole('radio', { name: /Instructor/ }));
    expect(screen.getByText(text.role.twoStep)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: text.role.saveLabel('Alumna Prueba') }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      'Alumna Prueba pasa de Alumno a Instructor. Podrá crear y editar sus materias.',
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
    await user.click(screen.getByRole('radio', { name: /Instructor/ }));
    expect(screen.queryByText(text.role.twoStep)).not.toBeInTheDocument();
  });

  it('el dueño nombra administradores con set_user_role y la frase del efecto', async () => {
    asCaller('owner');
    const api = makeApi();
    const user = await open(api);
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
    const radio = screen.getByRole('radio', { name: /Administrador/ });
    expect(radio).toBeDisabled();
    expect(
      screen.getByText(/Solo el dueño puede nombrar o quitar administradores/),
    ).toBeInTheDocument();
    await user.click(radio);
    expect(
      screen.queryByRole('button', { name: text.role.saveLabel('Alumna Prueba') }),
    ).not.toBeInTheDocument();
    expect(api.setRole).not.toHaveBeenCalled();
  });

  it('no cambia su propio rol', async () => {
    const api = makeApi({ people: [person({ id: ME, role: 'admin' })] });
    await open(api);
    expect(screen.getByRole('radio', { name: /Alumno/ })).toBeDisabled();
    expect(screen.getAllByText(/No puedes cambiar tu propio rol/).length).toBeGreaterThan(0);
    expect(screen.getByText(text.card.you)).toBeInTheDocument();
  });

  it('un instructor con materias dice cuántas tiene y no se mueve', async () => {
    const api = makeApi({
      people: [person({ role: 'instructor' })],
      standing: { subjectCount: 2, promoter: null },
    });
    await open(api);
    expect(screen.getByRole('radio', { name: /Alumno/ })).toBeDisabled();
    expect(screen.getAllByText(/Tiene 2 materias/).length).toBeGreaterThan(0);
  });

  it('un rechazo del servidor sale en palabras y la confirmación sigue abierta', async () => {
    const api = makeApi({
      people: [person({ role: 'instructor' })],
      standing: { subjectCount: 0, promoter: null },
    });
    api.setInstructor.mockResolvedValueOnce({ ok: false, reason: 'instructor_has_subjects' });
    const user = await open(api);
    await user.click(screen.getByRole('radio', { name: /Alumno/ }));
    await user.click(screen.getByRole('button', { name: text.role.saveLabel('Alumna Prueba') }));
    await user.click(screen.getByRole('button', { name: text.role.confirm }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Primero reasigna sus materias');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.queryByText(/42501|22023/)).not.toBeInTheDocument();
  });

  it('Cancelar cierra la confirmación y devuelve el foco al botón', async () => {
    const api = makeApi();
    const user = await open(api);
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

describe('PeopleScreen. Promotor', () => {
  it('valida las tasas como el servidor y da de alta con motivo', async () => {
    const api = makeApi();
    const user = await open(api);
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
    await open(api);
    expect(
      screen.getByRole('switch', { name: new RegExp(text.promoter.switchLabel) }),
    ).toBeDisabled();
    expect(screen.getByText(text.promoter.self)).toBeInTheDocument();
    expect(api.savePromoter).not.toHaveBeenCalled();
  });

  it('muestra tasas y alumnos invitados y edita las tasas', async () => {
    const api = makeApi({ standing: { subjectCount: null, promoter: promoterRow() } });
    const user = await open(api);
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
    await user.click(screen.getByRole('switch', { name: new RegExp(text.promoter.switchLabel) }));
    await user.click(screen.getByRole('button', { name: text.promoter.revokeConfirm }));
    expect(await screen.findByText(text.promoter.reasonNeeded)).toBeInTheDocument();
    expect(api.revokePromoter).not.toHaveBeenCalled();
  });

  it('un invalid al guardar tasas dice qué revisar', async () => {
    const api = makeApi();
    api.savePromoter.mockResolvedValueOnce({ ok: false, reason: 'invalid' });
    const user = await open(api);
    await user.click(screen.getByRole('switch', { name: new RegExp(text.promoter.switchLabel) }));
    await user.click(screen.getByRole('button', { name: text.promoter.addLabel('Alumna Prueba') }));
    await user.click(screen.getByRole('button', { name: text.promoter.addConfirm }));
    expect(await screen.findByText(text.promoter.badRates)).toBeInTheDocument();
  });
});

describe('PeopleScreen. Bitácora', () => {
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
    await open(makeApi({ log: ok(entries) }));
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
    await user.click(await screen.findByRole('button', { name: text.log.more }));
    await waitFor(() => {
      expect(api.log).toHaveBeenLastCalledWith(LUCIA, 100);
    });
  });

  it('sin la función del servidor dice que estará disponible y lo demás funciona', async () => {
    const api = makeApi({ log: { ok: false, reason: 'log_missing' } });
    const user = await open(api);
    expect(await screen.findByText(text.log.unavailable)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Instructor/ }));
    expect(
      screen.getByRole('button', { name: text.role.saveLabel('Alumna Prueba') }),
    ).toBeEnabled();
  });

  it('un fallo de red en la bitácora se avisa con Reintentar', async () => {
    const api = makeApi({ log: { ok: false, reason: 'network' } });
    const user = await open(api);
    expect(await screen.findByText(/No pudimos cargar la bitácora/)).toBeInTheDocument();
    api.log.mockResolvedValueOnce(ok([]));
    const retries = screen.getAllByRole('button', { name: 'Reintentar' });
    await user.click(retries[retries.length - 1] as HTMLElement);
    expect(await screen.findByText(text.log.empty)).toBeInTheDocument();
  });
});

describe('PeopleScreen. Errores en palabras', () => {
  it('un permiso o una sesión que falló no se disfraza de problema de conexión', async () => {
    const api = makeApi();
    api.search.mockResolvedValueOnce({ ok: false, reason: 'not_admin' });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PeopleScreen api={api} />
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText(text.search.label), 'alumna@');
    await user.click(screen.getByRole('button', { name: text.search.button }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('permiso de administrador');
    expect(alert).not.toHaveTextContent('conexión');
  });

  it('la tarjeta y la bitácora dicen la razón real', async () => {
    const api = makeApi({ log: { ok: false, reason: 'no_session' } });
    api.standing.mockResolvedValue({ ok: false, reason: 'not_admin' });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PeopleScreen api={api} />
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText(text.search.label), 'alumna@');
    await user.click(screen.getByRole('button', { name: text.search.button }));
    await user.click(
      await screen.findByRole('button', { name: text.search.openLabel('Alumna Prueba') }),
    );
    expect(await screen.findByText(text.card.failedTitle)).toBeInTheDocument();
    expect(screen.getAllByText(/permiso de administrador/).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Tu sesión terminó/)).toBeInTheDocument();
  });
});
