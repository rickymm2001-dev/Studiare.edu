// @vitest-environment jsdom
// Personas, un panel de Administración (láminas 4 y 5). La tabla completa al llegar, buscar, filtrar y pasar de página, el rol
// y la comisión desde su renglón con confirmación, lo que el motor no permite, la ficha de un alumno y la de un instructor,
// sus dispositivos, su historial y los errores en palabras. Todos los datos son de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type { InstructorFile } from '@/data/admin/people/instructorFileTypes';
import type { PersonLogEntry } from '@/data/admin/people/peopleApi';
import { RecountContext } from '@/features/shared/panels/panelStatus';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText } from '@/i18n/lanes/people';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { fakeApi, ok as coursesOk } from '../courseAdminFakeApi';
import { targetState } from '../panelTarget';
import { namingState } from './naming';
import { UNAVAILABLE, done, fakeOpeningApi } from './openingFakeApi';
import {
  ANA,
  NAME,
  fakeWorld,
  file,
  ok,
  person,
  sanctionState,
  type FakeWorld,
} from './peopleFakeWorld';
import { PeoplePanel } from './PeoplePanel';

vi.setConfig({ testTimeout: 30_000 });

const calls = vi.hoisted(() => ({ resetMfa: vi.fn() }));
vi.mock('../accountCalls', () => ({ resetMfaNote: calls.resetMfa }));

const text = peopleLaneText;
const access = panelsLaneText.courseAdmin.access;
const ME = 'a1111111-5b7a-4a52-9d1e-0a1b2c3d4e5f';

const show = (w: FakeWorld, state?: unknown) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/admin/personas', state }]}>
      <RecountContext value={w.recount}>
        <PeoplePanel api={w.api} directory={w.directory} files={w.files} courses={w.courses} />
      </RecountContext>
    </MemoryRouter>,
  );

const asCaller = (role: 'admin' | 'owner') => {
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId: ME, email: 'yo@ejemplo.mx', role, alias: null },
    },
  });
};

beforeEach(() => {
  calls.resetMfa.mockReset();
  asCaller('admin');
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useCloud.setState({ state: { status: 'off' } });
});

const nameButton = (name = NAME) => screen.findByRole('button', { name: text.table.open(name) });

async function open(w: FakeWorld) {
  const user = userEvent.setup();
  show(w);
  await user.click(await nameButton());
  await screen.findByRole('heading', { name: NAME });
  return user;
}

const roleOf = (name = NAME) => screen.findByRole('combobox', { name: text.table.roleOf(name) });
const promoterOf = (name = NAME) =>
  screen.findByRole('checkbox', { name: text.table.promoterOf(name) });
const ask = () => within(screen.getByRole('alertdialog'));
const rowOf = (value: string) => within(screen.getByText(value).closest('tr') as HTMLElement);

describe('PeoplePanel. La tabla', () => {
  it('al llegar trae a todas las personas con sus datos, y sin dato lo dice', async () => {
    const w = fakeWorld({
      rows: [
        person(),
        person({ userId: 'b', fullName: null, alias: 'sin nombre completo', university: null }),
        person({ userId: 'c', fullName: 'Alguien del Equipo', role: 'admin', courses: 0 }),
      ],
    });
    show(w);
    const table = await screen.findByRole('table', { name: text.table.caption });
    expect(w.directory.list).toHaveBeenCalledWith({
      query: '',
      filter: 'all',
      page: 0,
      pageSize: 10,
    });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(Object.values(text.table.columns));
    expect(rowOf(NAME).getByText('alumna@ejemplo.mx')).toBeInTheDocument();
    expect(rowOf(NAME).getByText('Universidad de Prueba')).toBeInTheDocument();
    expect(rowOf(NAME).getByText('01/11/2026')).toBeInTheDocument();
    expect(rowOf('sin nombre completo').getByText(text.table.noData)).toBeInTheDocument();
    // El equipo ve todo, así que no se le cuentan cursos
    expect(rowOf('Alguien del Equipo').getByText(text.table.allCourses)).toBeInTheDocument();
    expect(screen.queryByText(ANA)).not.toBeInTheDocument();
  });

  it('busca con Enter, filtra con lo ya buscado y cambia cuántos se ven', async () => {
    const w = fakeWorld({ total: 40 });
    const user = userEvent.setup();
    show(w);
    await nameButton();
    const settled = () =>
      waitFor(() => {
        expect(screen.getByLabelText(text.pages.size)).toBeEnabled();
      });
    await user.type(screen.getByLabelText(text.search.label), ' alumna@ {Enter}');
    expect(w.directory.list).toHaveBeenLastCalledWith({
      query: 'alumna@',
      filter: 'all',
      page: 0,
      pageSize: 10,
    });
    await settled();
    await user.click(screen.getByRole('button', { name: text.pages.go(2) }));
    expect(w.directory.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    await settled();
    await user.selectOptions(screen.getByLabelText(text.search.filterLabel), 'promoter');
    expect(w.directory.list).toHaveBeenLastCalledWith({
      query: 'alumna@',
      filter: 'promoter',
      page: 0,
      pageSize: 10,
    });
    await settled();
    await user.selectOptions(screen.getByLabelText(text.pages.size), '25');
    expect(w.directory.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 0, pageSize: 25 }),
    );
  });

  it('filtra las cuentas suspendidas', async () => {
    const w = fakeWorld();
    const user = userEvent.setup();
    show(w);
    await nameButton();
    const filter = screen.getByLabelText(text.search.filterLabel);
    expect(
      within(filter).getByRole('option', { name: text.search.filters.suspended }),
    ).toBeInTheDocument();
    await user.selectOptions(filter, 'suspended');
    expect(w.directory.list).toHaveBeenLastCalledWith({
      query: '',
      filter: 'suspended',
      page: 0,
      pageSize: 10,
    });
    expect(await nameButton()).toBeInTheDocument();
  });

  it('con el servidor de antes el filtro de suspendidas dice que llega después', async () => {
    const w = fakeWorld();
    const user = userEvent.setup();
    show(w);
    await nameButton();
    // La base de antes rechaza el filtro con 22023, que llega como invalid
    w.directory.list.mockResolvedValueOnce({ ok: false, reason: 'invalid' });
    await user.selectOptions(screen.getByLabelText(text.search.filterLabel), 'suspended');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.search.suspendedUnavailable);
    expect(alert).not.toHaveTextContent(text.failures.invalid);
  });

  it('sin resultados lo dice, y una falla trae su razón y Reintentar', async () => {
    const w = fakeWorld({ rows: [] });
    w.directory.list.mockResolvedValueOnce({ ok: false, reason: 'not_admin' });
    const user = userEvent.setup();
    show(w);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.search.failed);
    expect(alert).toHaveTextContent(text.failures.not_admin);
    expect(alert).not.toHaveTextContent('conexión');
    await user.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.search.none)).toBeInTheDocument();
  });
});

describe('PeoplePanel. Venir de otro panel', () => {
  it.each([
    ['instructor', panelsNav.paths.adminCourses],
    ['promoter', panelsNav.paths.adminCommissions],
  ] as const)('para nombrar a un %s dice qué hacer y cómo volver', async (naming, back) => {
    show(fakeWorld(), namingState(naming));
    expect(screen.getByText(text.naming.hint[naming])).toBeVisible();
    expect(screen.getByRole('link', { name: text.naming.back[naming] })).toHaveAttribute(
      'href',
      back,
    );
    await nameButton();
  });

  it('un aviso abre la ficha de esa persona, buscada por su correo', async () => {
    const w = fakeWorld();
    show(w, targetState({ person: { userId: ANA, email: 'alumna@ejemplo.mx', alias: 'alu' } }));
    expect(await screen.findByRole('heading', { name: NAME })).toBeInTheDocument();
    expect(w.directory.list).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'alumna@ejemplo.mx' }),
    );
    expect(screen.getByLabelText(text.search.label)).toHaveValue('alumna@ejemplo.mx');
  });
});

describe('PeoplePanel. El rol desde su renglón', () => {
  it('a instructor pide confirmación con el efecto y usa la función del instructor', async () => {
    const w = fakeWorld();
    const user = userEvent.setup();
    show(w);
    await user.selectOptions(await roleOf(), 'instructor');
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      text.role.confirmBody(
        NAME,
        text.roleName('student'),
        text.roleName('instructor'),
        text.role.effects.instructor,
      ),
    );
    expect(w.api.setInstructor).not.toHaveBeenCalled();
    await user.click(ask().getByRole('button', { name: text.role.confirm }));
    expect(await screen.findByText(text.role.changed(NAME, 'Instructor'))).toBeInTheDocument();
    expect(w.api.setInstructor).toHaveBeenCalledWith(ANA, true);
    expect(w.api.setRole).not.toHaveBeenCalled();
    expect(w.recount).toHaveBeenCalled();
    // La tabla se vuelve a leer
    expect(w.directory.list.mock.calls.length).toBeGreaterThan(1);
  });

  it('cancelar deja el rol como estaba', async () => {
    const w = fakeWorld();
    const user = userEvent.setup();
    show(w);
    const select = await roleOf();
    await user.selectOptions(select, 'instructor');
    await user.click(ask().getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(select).toHaveValue('student');
    expect(w.api.setInstructor).not.toHaveBeenCalled();
  });

  it('a un administrador se le nombra instructor en su curso, sin cambiarle el rol', async () => {
    const w = fakeWorld({ rows: [person({ role: 'admin' })] });
    show(w);
    const link = await screen.findByRole('link', { name: text.role.teachFor(NAME) });
    expect(link).toHaveAttribute('href', panelsNav.paths.adminCourses);
    cleanup();
    show(fakeWorld());
    await nameButton();
    expect(screen.queryByRole('link', { name: text.role.teachFor(NAME) })).toBeNull();
  });

  it('un admin no puede elegir Administrador, y el dueño sí', async () => {
    const w = fakeWorld();
    show(w);
    expect(
      within(await roleOf()).getByRole('option', { name: text.roleName('admin') }),
    ).toBeDisabled();
    cleanup();
    asCaller('owner');
    const user = userEvent.setup();
    show(w);
    await user.selectOptions(await roleOf(), 'admin');
    expect(screen.getByRole('alertdialog')).toHaveTextContent(text.role.effects.admin);
    await user.click(ask().getByRole('button', { name: text.role.confirm }));
    await waitFor(() => {
      expect(w.api.setRole).toHaveBeenCalledWith(ANA, 'admin');
    });
  });

  it('el propio rol y el del dueño solo se leen, con la razón', async () => {
    show(
      fakeWorld({
        rows: [
          person({ userId: ME, fullName: 'Mi Cuenta', role: 'admin' }),
          person({ userId: 'd', fullName: 'Quien es Dueño', role: 'owner' }),
        ],
      }),
    );
    await nameButton('Mi Cuenta');
    expect(screen.queryByRole('combobox', { name: /^Rol de/ })).not.toBeInTheDocument();
    expect(screen.getByText(text.roleName('owner'))).toHaveAttribute('title', text.role.ownerNote);
  });

  it('un rechazo del servidor sale en palabras y la pregunta sigue abierta', async () => {
    const w = fakeWorld({ rows: [person({ role: 'instructor' })] });
    w.api.setInstructor.mockResolvedValueOnce({ ok: false, reason: 'instructor_has_subjects' });
    const user = userEvent.setup();
    show(w);
    await user.selectOptions(await roleOf(), 'student');
    await user.click(ask().getByRole('button', { name: text.role.confirm }));
    expect(await ask().findByRole('alert')).toHaveTextContent(text.failures.instructorHasSubjects);
    expect(w.recount).not.toHaveBeenCalled();
  });
});

describe('PeoplePanel. La comisión desde su renglón', () => {
  it('marcarla lo hace promotor con la comisión normal, que pone la base', async () => {
    const w = fakeWorld();
    const user = userEvent.setup();
    show(w);
    await user.click(await promoterOf());
    expect(screen.getByRole('alertdialog')).toHaveTextContent(text.promoter.addBody(NAME));
    expect(w.api.savePromoter).not.toHaveBeenCalled();
    await user.click(ask().getByRole('button', { name: text.promoter.addConfirm }));
    expect(await screen.findByText(text.promoter.added(NAME))).toBeInTheDocument();
    expect(w.api.savePromoter).toHaveBeenCalledWith(ANA, {
      directPct: null,
      secondPct: null,
      note: null,
    });
  });

  it('quitarla explica el efecto y pide el motivo', async () => {
    const w = fakeWorld({ rows: [person({ promoter: true })] });
    const user = userEvent.setup();
    show(w);
    const box = await promoterOf();
    expect(box).toBeChecked();
    await user.click(box);
    expect(screen.getByRole('alertdialog')).toHaveTextContent(text.promoter.revokeBody(NAME));
    await user.click(ask().getByRole('button', { name: text.promoter.revokeConfirm }));
    expect(await ask().findByText(text.promoter.reasonNeeded)).toBeInTheDocument();
    expect(w.api.revokePromoter).not.toHaveBeenCalled();
    await user.type(ask().getByLabelText(text.promoter.reasonLabel), 'Ya no invita');
    await user.click(ask().getByRole('button', { name: text.promoter.revokeConfirm }));
    expect(await screen.findByText(text.promoter.revoked(NAME))).toBeInTheDocument();
    expect(w.api.revokePromoter).toHaveBeenCalledWith(ANA, 'Ya no invita');
  });

  it('nadie se nombra promotor a sí mismo', async () => {
    show(fakeWorld({ rows: [person({ userId: ME, role: 'admin' })] }));
    expect(await promoterOf()).toBeDisabled();
  });
});

describe('PeoplePanel. La ficha de un alumno', () => {
  it('sale debajo de la tabla con el foco, sus cursos, sus dispositivos y su historial', async () => {
    const w = fakeWorld();
    w.courses = fakeApi({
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
    const user = await open(w);
    expect(screen.getByRole('heading', { name: NAME })).toHaveFocus();
    expect(screen.getByRole('table', { name: text.table.caption })).toBeInTheDocument();
    expect(await screen.findByText(/Curso de prueba/)).toBeVisible();
    expect(screen.getByRole('region', { name: access.giveTitle })).toBeVisible();
    expect(await screen.findByText('Safari en iOS')).toBeVisible();
    expect(screen.getByText(text.device.unnamed)).toBeVisible();
    expect(await screen.findByText(text.log.empty)).toBeVisible();
    // Un alumno no lleva semblanza
    expect(w.files.read).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: text.card.closeLabel(NAME) }));
    expect(screen.queryByRole('heading', { name: NAME })).not.toBeInTheDocument();
    const button = await nameButton();
    await waitFor(() => {
      expect(button).toHaveFocus();
    });
  });

  it('libera un dispositivo con confirmación, lo dice y relee la lista y el historial', async () => {
    const w = fakeWorld();
    const user = await open(w);
    await user.click(
      await screen.findByRole('button', { name: text.device.releaseFor('Safari en iOS') }),
    );
    expect(w.directory.releaseDevice).not.toHaveBeenCalled();
    const logs = w.api.log.mock.calls.length;
    await user.click(ask().getByRole('button', { name: text.device.confirm }));
    expect(await screen.findByText(text.device.released('Safari en iOS'))).toBeInTheDocument();
    expect(w.directory.releaseDevice).toHaveBeenCalledWith(ANA, '1');
    expect(w.directory.devices).toHaveBeenCalledTimes(2);
    await waitFor(() => {
      expect(w.api.log.mock.calls.length).toBeGreaterThan(logs);
    });
    // Un admin no restablece la verificación de nadie
    expect(screen.queryByRole('button', { name: text.device.resetMfa })).not.toBeInTheDocument();
  });

  it('el dueño restablece la verificación en dos pasos de alguien del equipo', async () => {
    asCaller('owner');
    calls.resetMfa.mockResolvedValue({ kind: 'ok', text: 'Quedó restablecida' });
    const user = await open(fakeWorld({ rows: [person({ role: 'admin' })] }));
    await user.click(await screen.findByRole('button', { name: text.device.resetMfa }));
    expect(calls.resetMfa).not.toHaveBeenCalled();
    await user.click(ask().getByRole('button', { name: text.device.resetMfaConfirm }));
    expect(await screen.findByText('Quedó restablecida')).toBeInTheDocument();
    expect(calls.resetMfa).toHaveBeenCalledWith({ id: ANA, alias: NAME });
  });
});

describe('PeoplePanel. La ficha de un instructor', () => {
  const instructor = (value: InstructorFile | null = file()) =>
    fakeWorld({ rows: [person({ role: 'instructor' })], file: value });
  const part = async (title: string) => within(await screen.findByRole('region', { name: title }));

  it('empieza con su semblanza y su foto, con sus datos, y lo demás queda cerrado', async () => {
    const w = instructor();
    await open(w);
    const bio = await part(text.file.bio.title);
    expect(bio.getByText(text.file.states.review)).toBeVisible();
    for (const value of [
      /Instructora de Prueba/,
      /13 de febrero de 2001/,
      /Fisiología/,
      /12345678/,
    ]) {
      expect(bio.getByText(value)).toBeVisible();
    }
    expect((await part(text.file.photo.title)).getByText(text.file.states.approved)).toBeVisible();
    expect(w.courses.listUserAccess).not.toHaveBeenCalled();
    expect(w.directory.devices).not.toHaveBeenCalled();
    expect(w.api.log).not.toHaveBeenCalled();
  });

  it('la de un administrador va en un apartado cerrado, que llega abierto desde Crear perfil', async () => {
    const staff = () =>
      fakeWorld({ rows: [person({ role: 'admin', email: 'admin@ejemplo.mx' })], file: null });
    const first = staff();
    const user = await open(first);
    const toggle = await screen.findByText(text.card.staffFile);
    expect(toggle.closest('details')).not.toHaveAttribute('open');
    expect(first.files.read).not.toHaveBeenCalled();
    await user.click(toggle);
    await part(text.file.bio.title);
    expect(first.files.read).toHaveBeenCalledWith(ANA);
    cleanup();
    const second = staff();
    show(
      second,
      targetState({
        person: { userId: ANA, email: 'admin@ejemplo.mx', alias: 'alu' },
        instructorFile: true,
      }),
    );
    await part(text.file.bio.title);
    expect(screen.getByText(text.card.staffFile).closest('details')).toHaveAttribute('open');
    expect(second.files.read).toHaveBeenCalledWith(ANA);
  });

  it('cada parte se pide, se autoriza y se oculta por su lado', async () => {
    const w = instructor();
    const user = await open(w);
    const bio = await part(text.file.bio.title);
    await user.click(bio.getByRole('button', { name: text.file.bio.approve }));
    expect(await screen.findByText(text.file.bio.approvedNote)).toBeVisible();
    expect(w.files.review).toHaveBeenLastCalledWith(ANA, 'bio', 'approved');
    expect(w.recount).toHaveBeenCalled();
    const photo = await part(text.file.photo.title);
    // Ya autorizada, no se vuelve a autorizar
    expect(photo.getByRole('button', { name: text.file.photo.approve })).toBeDisabled();
    await user.click(photo.getByRole('button', { name: text.file.photo.hide }));
    expect(await screen.findByText(text.file.photo.hiddenNote)).toBeVisible();
    expect(w.files.review).toHaveBeenLastCalledWith(ANA, 'photo', 'hidden');
    await user.click(photo.getByRole('button', { name: text.file.photo.request }));
    await waitFor(() => {
      expect(w.files.request).toHaveBeenCalledWith(ANA, 'photo');
    });
  });

  it('el perfil completo se publica y se oculta abajo, con el camino a su página', async () => {
    const w = instructor();
    const user = await open(w);
    expect(await screen.findByRole('button', { name: text.file.unpublish })).toBeDisabled();
    w.files.read.mockResolvedValue(ok(file({ published: true })));
    await user.click(screen.getByRole('button', { name: text.file.publish }));
    expect(w.files.publish).toHaveBeenCalledWith(ANA, true);
    expect(await screen.findByRole('link', { name: text.file.see })).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.file.unpublish }));
    await waitFor(() => {
      expect(w.files.publish).toHaveBeenLastCalledWith(ANA, false);
    });
  });

  it('sin semblanza se escribe ahí mismo, revisa el nombre y la cédula y guarda lo tecleado', async () => {
    const w = instructor(null);
    const user = await open(w);
    expect((await part(text.file.bio.title)).getByText(text.file.bio.none)).toBeVisible();
    expect(screen.getByRole('button', { name: text.file.publish })).toBeDisabled();
    expect(screen.getByText(text.file.photo.needsBio)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.file.bio.write }));
    const form = text.file.form;
    // Empieza con lo que la persona dio en su cuenta
    const name = screen.getByLabelText(form.name);
    expect(name).toHaveValue(NAME);
    expect(screen.getByLabelText(form.university)).toHaveValue('Universidad de Prueba');
    await user.clear(name);
    await user.type(screen.getByLabelText(form.license), '12A');
    await user.click(screen.getByRole('button', { name: form.save }));
    expect(screen.getByText(form.nameNeeded)).toBeVisible();
    expect(screen.getByText(form.licenseWrong)).toBeVisible();
    expect(w.files.save).not.toHaveBeenCalled();
    await user.type(name, 'Instructora Nueva');
    await user.clear(screen.getByLabelText(form.license));
    await user.type(screen.getByLabelText(form.license), '1234-5678');
    await user.type(screen.getByRole('textbox', { name: form.bio }), 'Da clases.');
    await user.click(screen.getByRole('button', { name: form.save }));
    expect(await screen.findByText(form.saved)).toBeVisible();
    expect(w.files.save).toHaveBeenCalledWith(ANA, {
      displayName: 'Instructora Nueva',
      tagline: '',
      bio: 'Da clases.',
      discipline: '',
      license: '12345678',
      university: 'Universidad de Prueba',
      birthDate: null,
    });
  });

  it('lo que la base no acepta se dice con sus palabras y lo tecleado no se pierde', async () => {
    const w = instructor();
    w.files.save.mockResolvedValue({
      ok: false,
      reason: 'invalid',
      message: 'La fecha no es válida.',
    });
    const user = await open(w);
    await user.click(await screen.findByRole('button', { name: text.file.bio.edit }));
    await user.click(screen.getByRole('button', { name: text.file.form.save }));
    expect(await screen.findByText('La fecha no es válida.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: text.file.form.bio })).toHaveValue(
      'Semblanza de prueba.',
    );
  });
});

describe('PeoplePanel. El historial', () => {
  const entries: PersonLogEntry[] = [
    {
      at: '2026-12-10T20:30:00Z',
      source: 'role',
      action: 'role_changed',
      actorAlias: 'Admin de prueba',
      detail: { old_role: 'student', new_role: 'instructor' },
      note: null,
    },
    {
      at: '2026-12-09T20:30:00Z',
      source: 'promoter',
      action: 'add',
      actorAlias: 'Admin de prueba',
      detail: { direct_pct: 20, second_pct: 10 },
      note: 'por su canal',
    },
  ];

  it('pinta frases legibles con el motivo entre comillas', async () => {
    const w = fakeWorld();
    w.api.log.mockResolvedValue(ok(entries));
    await open(w);
    const list = within(await screen.findByRole('list', { name: text.log.title }));
    expect(
      list.getByText('Admin de prueba cambió el rol de Alumno a Instructor'),
    ).toBeInTheDocument();
    expect(list.getByText('“por su canal”')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.log.more })).not.toBeInTheDocument();
  });

  it('Ver más pide más renglones cuando la página venía llena', async () => {
    const base = entries[0] as PersonLogEntry;
    const w = fakeWorld();
    w.api.log.mockResolvedValue(
      ok(
        Array.from({ length: 50 }, (_, index) => ({
          ...base,
          at: `2026-11-${String((index % 28) + 1).padStart(2, '0')}T10:00:00Z`,
        })),
      ),
    );
    const user = await open(w);
    await user.click(await screen.findByRole('button', { name: text.log.more }));
    await waitFor(() => {
      expect(w.api.log).toHaveBeenLastCalledWith(ANA, 100);
    });
  });

  it('al llegar al tope dice que solo se muestran los más recientes y ya no ofrece más', async () => {
    const base = entries[0] as PersonLogEntry;
    const page = (length: number) =>
      ok(
        Array.from({ length }, (_, index) => ({
          ...base,
          at: `2026-11-${String((index % 28) + 1).padStart(2, '0')}T10:00:00Z`,
        })),
      );
    const w = fakeWorld();
    w.api.log.mockImplementation((_user: string, limit: number) => Promise.resolve(page(limit)));
    const user = await open(w);
    const capped = text.log.capped(200);
    expect(capped).toBe('Se muestran los 200 movimientos más recientes.');
    for (const limit of [100, 150, 200]) {
      expect(screen.queryByText(capped)).not.toBeInTheDocument();
      await user.click(await screen.findByRole('button', { name: text.log.more }));
      await waitFor(() => {
        expect(w.api.log).toHaveBeenLastCalledWith(ANA, limit);
      });
    }
    expect(await screen.findByText(capped)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.log.more })).not.toBeInTheDocument();
  });

  it('una falla dice su razón y se reintenta sin tocar lo demás', async () => {
    const w = fakeWorld();
    w.api.log.mockResolvedValueOnce({ ok: false, reason: 'no_session' });
    const user = await open(w);
    expect(await screen.findByText(text.log.failed(text.failures.no_session))).toBeInTheDocument();
    expect(await screen.findByText('Safari en iOS')).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.log.empty)).toBeInTheDocument();
  });

  it('sin la función del servidor dice que estará disponible', async () => {
    const w = fakeWorld();
    w.api.log.mockResolvedValue({ ok: false, reason: 'log_missing' });
    await open(w);
    expect(await screen.findByText(text.log.unavailable)).toBeInTheDocument();
  });
});

describe('PeoplePanel. Eliminar una cuenta', () => {
  const zone = () => within(screen.getByRole('region', { name: text.remove.zone }));
  const removeButton = () => zone().getByRole('button', { name: text.remove.buttonFor(NAME) });

  it('pregunta al servidor, dice qué se borra y qué queda, y pide escribir el correo antes de eliminar', async () => {
    const w = fakeWorld();
    const user = await open(w);
    await user.click(removeButton());
    const dialog = await zone().findByRole('alertdialog');
    expect(w.api.deleteCheck).toHaveBeenCalledWith(ANA);
    expect(dialog).toHaveTextContent(text.remove.body);
    expect(dialog).toHaveTextContent(text.remove.kept);
    // Sin el correo, o con otro, no se elimina nada
    await user.click(within(dialog).getByRole('button', { name: text.remove.confirm }));
    expect(await within(dialog).findByText(text.remove.mismatch)).toBeVisible();
    await user.type(within(dialog).getByLabelText(text.remove.typeLabel), 'otra@ejemplo.mx');
    await user.click(within(dialog).getByRole('button', { name: text.remove.confirm }));
    expect(await within(dialog).findByText(text.remove.mismatch)).toBeVisible();
    expect(w.api.deleteUser).not.toHaveBeenCalled();
    await user.clear(within(dialog).getByLabelText(text.remove.typeLabel));
    await user.type(within(dialog).getByLabelText(text.remove.typeLabel), ' Alumna@Ejemplo.mx ');
    await user.click(within(dialog).getByRole('button', { name: text.remove.confirm }));
    // La ficha se cierra, el aviso sale arriba y la tabla se lee otra vez
    expect(await screen.findByText(text.remove.done(NAME))).toBeVisible();
    expect(w.api.deleteUser).toHaveBeenCalledWith(ANA);
    expect(screen.queryByRole('heading', { name: NAME })).toBeNull();
    expect(w.directory.list).toHaveBeenCalledTimes(2);
    expect(w.recount).toHaveBeenCalled();
  });

  it('si el servidor dice que no se puede, sale el motivo y no se pregunta nada', async () => {
    const w = fakeWorld({ rows: [person({ role: 'instructor' })] });
    w.api.deleteCheck.mockResolvedValue(ok({ blocker: 'instructor_has_subjects' }));
    const user = await open(w);
    await user.click(removeButton());
    expect(await zone().findByText(text.failures.instructorHasSubjects)).toBeVisible();
    expect(zone().queryByRole('alertdialog')).toBeNull();
    expect(w.api.deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ['delete_has_paid_orders', 'compras pagadas'],
    ['delete_has_open_order', 'un pago en curso'],
    ['delete_has_commission_balance', 'saldo de comisiones por pagar'],
  ] as const)(
    'una cuenta con %s no se elimina, se explica y no se pide el correo',
    async (blocker, words) => {
      const w = fakeWorld();
      w.api.deleteCheck.mockResolvedValue(ok({ blocker }));
      const user = await open(w);
      await user.click(removeButton());
      const reason = await zone().findByRole('alert');
      expect(reason).toHaveTextContent(text.failures[blocker]);
      expect(reason).toHaveTextContent(words);
      // Sin confirmación ni campo para el correo. No hay nada que el administrador pueda hacer aquí
      expect(zone().queryByRole('alertdialog')).toBeNull();
      expect(zone().queryByLabelText(text.remove.typeLabel)).toBeNull();
      expect(w.api.deleteUser).not.toHaveBeenCalled();
      expect(screen.getByRole('heading', { name: NAME })).toBeVisible();
    },
  );

  it('si el servidor rechaza al eliminar, el motivo sale en la confirmación y la ficha sigue', async () => {
    const w = fakeWorld();
    w.api.deleteUser.mockResolvedValue({ ok: false, reason: 'delete_active_subscription' });
    const user = await open(w);
    await user.click(removeButton());
    const dialog = await zone().findByRole('alertdialog');
    await user.type(within(dialog).getByLabelText(text.remove.typeLabel), 'alumna@ejemplo.mx');
    await user.click(within(dialog).getByRole('button', { name: text.remove.confirm }));
    expect(await within(dialog).findByText(text.failures.delete_active_subscription)).toBeVisible();
    expect(screen.getByRole('heading', { name: NAME })).toBeVisible();
  });

  it('nadie elimina su propia cuenta, ni la del dueño, ni un admin la de otro admin', async () => {
    const mine = fakeWorld({ rows: [person({ userId: ME, role: 'admin' })] });
    await open(mine);
    expect(zone().getByText(text.remove.selfNote)).toBeVisible();
    expect(zone().queryByRole('button')).toBeNull();
    cleanup();
    await open(fakeWorld({ rows: [person({ role: 'owner' })] }));
    expect(zone().getByText(text.failures.delete_owner)).toBeVisible();
    expect(zone().queryByRole('button')).toBeNull();
    cleanup();
    await open(fakeWorld({ rows: [person({ role: 'admin' })] }));
    expect(zone().getByText(text.failures.delete_admin_needs_owner)).toBeVisible();
    expect(zone().queryByRole('button')).toBeNull();
    cleanup();
    // El dueño sí puede eliminar a un administrador
    asCaller('owner');
    await open(fakeWorld({ rows: [person({ role: 'admin' })] }));
    expect(removeButton()).toBeVisible();
  });
});

describe('PeoplePanel. Suspender una cuenta', () => {
  const copy = text.sanction;
  const zone = () => within(screen.getByRole('region', { name: copy.title }));
  const suspended = (patch: object = {}) =>
    sanctionState({
      suspension: {
        reason: 'Subió las clases a un grupo',
        suspendedAt: '2026-12-17T18:00:00Z',
        origin: 'admin',
        ...patch,
      },
      blocker: 'suspend_already',
      times: 1,
    });

  it('dice qué bloquea, pide el motivo antes de suspender y relee el estado y el historial', async () => {
    const w = fakeWorld();
    const user = await open(w);
    expect(await zone().findByText(copy.what)).toBeVisible();
    expect(w.api.sanctionState).toHaveBeenCalledWith(ANA);
    await user.click(zone().getByRole('button', { name: copy.buttonFor(NAME) }));
    const dialog = zone().getByRole('alertdialog');
    expect(dialog).toHaveTextContent(copy.confirmBody);
    // Sin motivo no se suspende
    await user.click(within(dialog).getByRole('button', { name: copy.confirm }));
    expect(await within(dialog).findByText(copy.reasonNeeded)).toBeVisible();
    expect(w.api.suspend).not.toHaveBeenCalled();
    w.api.sanctionState.mockResolvedValue(ok(suspended()));
    await user.type(
      within(dialog).getByLabelText(copy.reasonLabel),
      ' Subió las clases a un grupo ',
    );
    await user.click(within(dialog).getByRole('button', { name: copy.confirm }));
    expect(await zone().findByText(copy.done(NAME))).toBeVisible();
    expect(w.api.suspend).toHaveBeenCalledWith(ANA, 'Subió las clases a un grupo');
    // Ya suspendida. Lo dice arriba, junto al nombre, y en su apartado, con el motivo y el botón para levantarla
    expect(await zone().findByText(copy.badge)).toBeVisible();
    expect(screen.getAllByText(copy.badge)).toHaveLength(2);
    expect(zone().getByText('Subió las clases a un grupo')).toBeVisible();
    expect(zone().getByRole('button', { name: copy.liftFor(NAME) })).toBeVisible();
    expect(zone().queryByRole('button', { name: copy.buttonFor(NAME) })).toBeNull();
    expect(w.api.log.mock.calls.length).toBeGreaterThan(1);
  });

  it('una cuenta suspendida se levanta con confirmación, y la nota es opcional', async () => {
    const w = fakeWorld();
    w.api.sanctionState.mockResolvedValue(ok(suspended()));
    const user = await open(w);
    await user.click(await zone().findByRole('button', { name: copy.liftFor(NAME) }));
    const dialog = zone().getByRole('alertdialog');
    expect(dialog).toHaveTextContent(copy.liftBody);
    w.api.sanctionState.mockResolvedValue(ok(sanctionState({ times: 1 })));
    await user.click(within(dialog).getByRole('button', { name: copy.liftConfirm }));
    expect(await zone().findByText(copy.lifted(NAME))).toBeVisible();
    expect(w.api.unsuspend).toHaveBeenCalledWith(ANA, null);
    // Vuelve el botón de suspender y queda dicho que ya estuvo suspendida
    expect(await zone().findByRole('button', { name: copy.buttonFor(NAME) })).toBeVisible();
    expect(zone().getByText(copy.times(1))).toBeVisible();
    expect(screen.queryByText(copy.badge)).toBeNull();
  });

  it('la que suspendió el sistema al registrarse lo dice', async () => {
    const w = fakeWorld();
    w.api.sanctionState.mockResolvedValue(ok(suspended({ origin: 'sanctioned_signup' })));
    await open(w);
    expect(await zone().findByText(copy.bySignup)).toBeVisible();
  });

  it('con un plan con tarjeta activo no se ofrece suspender y se explica', async () => {
    const w = fakeWorld();
    w.api.sanctionState.mockResolvedValue(
      ok(sanctionState({ blocker: 'suspend_active_subscription' })),
    );
    await open(w);
    expect(await zone().findByRole('alert')).toHaveTextContent(
      text.failures.suspend_active_subscription,
    );
    expect(zone().queryByRole('button')).toBeNull();
  });

  it('si el servidor rechaza al suspender, el motivo sale en la confirmación', async () => {
    const w = fakeWorld();
    w.api.suspend.mockResolvedValue({ ok: false, reason: 'suspend_active_subscription' });
    const user = await open(w);
    await user.click(await zone().findByRole('button', { name: copy.buttonFor(NAME) }));
    const dialog = zone().getByRole('alertdialog');
    await user.type(within(dialog).getByLabelText(copy.reasonLabel), 'Grabó la pantalla');
    await user.click(within(dialog).getByRole('button', { name: copy.confirm }));
    expect(
      await within(dialog).findByText(text.failures.suspend_active_subscription),
    ).toBeVisible();
    expect(w.api.sanctionState).toHaveBeenCalledTimes(1);
  });

  it('nadie suspende su propia cuenta ni la de alguien del equipo, y ni se le pregunta al servidor', async () => {
    const mine = fakeWorld({ rows: [person({ userId: ME, role: 'admin' })] });
    await open(mine);
    expect(zone().getByText(copy.selfNote)).toBeVisible();
    expect(zone().queryByRole('button')).toBeNull();
    expect(mine.api.sanctionState).not.toHaveBeenCalled();
    cleanup();
    const staff = fakeWorld({ rows: [person({ role: 'instructor' })] });
    await open(staff);
    expect(zone().getByText(copy.staffNote)).toBeVisible();
    expect(zone().queryByRole('button')).toBeNull();
    expect(staff.api.sanctionState).not.toHaveBeenCalled();
  });

  it('sin la migración aplicada dice que estará disponible, sin botón', async () => {
    const w = fakeWorld();
    w.api.sanctionState.mockResolvedValue({ ok: false, reason: 'sanction_unavailable' });
    await open(w);
    expect(await zone().findByText(text.failures.sanction_unavailable)).toBeVisible();
    expect(zone().queryByRole('button')).toBeNull();
  });

  it('una falla al leer el estado se dice y se reintenta', async () => {
    const w = fakeWorld();
    w.api.sanctionState.mockResolvedValueOnce({ ok: false, reason: 'network' });
    const user = await open(w);
    expect(await zone().findByText(text.failures.network)).toBeVisible();
    await user.click(zone().getByRole('button', { name: text.retry }));
    expect(await zone().findByRole('button', { name: copy.buttonFor(NAME) })).toBeVisible();
  });

  it('Quitar por sanción solo sale en un acceso de compra con el ajuste prendido', async () => {
    const purchase = {
      id: '22222222-2222-4222-8222-222222222222',
      scope: 'subject' as const,
      title: 'Fisiología',
      source: 'purchase' as const,
      state: 'active' as const,
      startsAt: '2026-12-01T12:00:00Z',
      endsAt: '2027-06-01T12:00:00Z',
      createdAt: '2026-12-01T12:00:00Z',
      note: null,
      revokedAt: null,
      revokeReason: null,
    };
    const off = fakeWorld();
    off.courses.listUserAccess.mockResolvedValue(coursesOk([purchase]));
    await open(off);
    expect(await screen.findByText(access.revokeByRefund)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Quitar por sanción/ })).toBeNull();
    cleanup();
    const on = fakeWorld();
    on.courses.listUserAccess.mockResolvedValue(coursesOk([purchase]));
    on.api.sanctionState.mockResolvedValue(ok(sanctionState({ purchaseRevokeEnabled: true })));
    const user = await open(on);
    await user.click(await screen.findByRole('button', { name: /^Quitar por sanción/ }));
    const dialog = screen.getByRole('alertdialog');
    await user.type(
      within(dialog).getByLabelText(copy.revoke.reasonLabel),
      'Subió las clases a un grupo',
    );
    await user.click(within(dialog).getByRole('button', { name: copy.revoke.confirm }));
    expect(await screen.findByText(copy.revoke.done)).toBeVisible();
    expect(on.api.revokePurchasedAccess).toHaveBeenCalledWith(
      purchase.id,
      'Subió las clases a un grupo',
    );
  });
});

describe('PeoplePanel. Nombrar instructor de un curso desde la ficha', () => {
  const S1 = 'd4444444-5b7a-4a52-9d1e-0a1b2c3d4e5f';
  const S2 = 'e5555555-5b7a-4a52-9d1e-0a1b2c3d4e5f';
  const subjects = [
    { id: S1, title: 'Fisiología', status: 'published', instructorId: null, instructorAlias: null },
    { id: S2, title: 'Anatomía', status: 'draft', instructorId: 'otro', instructorAlias: 'Otra' },
  ];
  const world = (role: string, overrides: Record<string, unknown> = {}) => {
    const w = fakeWorld({ rows: [person({ role })], file: null });
    w.courses = fakeApi({ listSubjects: () => Promise.resolve(coursesOk(subjects)), ...overrides });
    return w;
  };
  const section = async (user: ReturnType<typeof userEvent.setup>) => {
    const toggle = await screen.findByText(text.teach.title);
    await user.click(toggle);
    return within(toggle.closest('details') as HTMLElement);
  };

  it('a un administrador se le nombra en un curso sin cambiarle el rol', async () => {
    const w = world('admin');
    const user = await open(w);
    const box = await section(user);
    expect(await box.findByText(text.teach.staffNote)).toBeVisible();
    expect(box.getByText(text.teach.none)).toBeVisible();
    await user.selectOptions(box.getByLabelText(text.teach.pickLabel), S1);
    await user.click(box.getByRole('button', { name: text.teach.assignFor(NAME) }));
    expect(await box.findByText(text.teach.done(NAME, 'Fisiología'))).toBeVisible();
    expect(w.courses.assignSubjectInstructor).toHaveBeenCalledWith(S1, ANA);
    expect(w.api.setInstructor).not.toHaveBeenCalled();
    expect(w.api.setRole).not.toHaveBeenCalled();
  });

  it('si el curso ya tiene instructor, pregunta antes de pasarlo', async () => {
    const w = world('instructor');
    const user = await open(w);
    const box = await section(user);
    await user.selectOptions(await box.findByLabelText(text.teach.pickLabel), S2);
    await user.click(box.getByRole('button', { name: text.teach.assignFor(NAME) }));
    expect(w.courses.assignSubjectInstructor).not.toHaveBeenCalled();
    const dialog = box.getByRole('alertdialog');
    await user.click(
      within(dialog).getByRole('button', {
        name: panelsLaneText.courseAdmin.instructors.reassignConfirm,
      }),
    );
    await waitFor(() => {
      expect(w.courses.assignSubjectInstructor).toHaveBeenCalledWith(S2, ANA);
    });
  });

  it('si el servidor rechaza, se dice su motivo y no uno genérico', async () => {
    const w = world('admin', {
      assignSubjectInstructor: () =>
        Promise.resolve({
          ok: false,
          reason: 'invalid',
          message: 'Esa cuenta no puede dar cursos',
        }),
    });
    const user = await open(w);
    const box = await section(user);
    await user.selectOptions(await box.findByLabelText(text.teach.pickLabel), S1);
    await user.click(box.getByRole('button', { name: text.teach.assignFor(NAME) }));
    expect(await box.findByText('Esa cuenta no puede dar cursos')).toBeVisible();
  });

  it('un alumno no trae ese apartado, a él se le da el rol en la tabla', async () => {
    await open(world('student'));
    expect(screen.queryByText(text.teach.title)).toBeNull();
  });
});

describe('PeoplePanel. Las herramientas de la apertura', () => {
  const opening = openingToolsText;
  const showWith = (w: FakeWorld, api: ReturnType<typeof fakeOpeningApi>, state?: unknown) =>
    render(
      <MemoryRouter initialEntries={[{ pathname: '/admin/personas', state }]}>
        <RecountContext value={w.recount}>
          <PeoplePanel
            api={w.api}
            directory={w.directory}
            files={w.files}
            courses={w.courses}
            opening={api}
          />
        </RecountContext>
      </MemoryRouter>,
    );

  it('arriba de la tabla dice cuántas cuentas siguen sin contraseña y ofrece dar acceso a varios', async () => {
    const api = fakeOpeningApi({
      withoutPassword: () => Promise.resolve(done({ rows: [], total: 41 })),
    });
    showWith(fakeWorld(), api);
    expect(await screen.findByText(opening.pending.summary(41))).toBeInTheDocument();
    expect(screen.getByText(opening.pending.title)).toBeInTheDocument();
    expect(screen.getByText(opening.batch.title)).toBeInTheDocument();
    expect(screen.getByText(opening.batch.summary)).toBeInTheDocument();
    // La tabla de personas sigue igual
    expect(await screen.findByRole('table', { name: text.table.caption })).toBeInTheDocument();
  });

  it('sin las funciones en el servidor, las dos dicen que llegan con la próxima actualización', async () => {
    const api = fakeOpeningApi({ withoutPassword: () => Promise.resolve(UNAVAILABLE) });
    showWith(fakeWorld(), api);
    await waitFor(() => {
      expect(screen.getAllByText(opening.unavailableSummary)).toHaveLength(2);
    });
    expect(screen.queryByText(/conexión/i)).toBeNull();
    await nameButton();
  });

  it('al nombrar a alguien desde otro panel no salen', async () => {
    const api = fakeOpeningApi();
    showWith(fakeWorld(), api, namingState('instructor'));
    await nameButton();
    expect(screen.queryByText(opening.pending.title)).toBeNull();
    expect(screen.queryByText(opening.batch.title)).toBeNull();
    expect(api.withoutPassword).not.toHaveBeenCalled();
  });

  it('la ficha dice si ya creó su contraseña y cuándo entró', async () => {
    const api = fakeOpeningApi({
      signIn: () => Promise.resolve(done({ hasPassword: false, lastSignInAt: null })),
    });
    const user = userEvent.setup();
    showWith(fakeWorld(), api);
    await user.click(await nameButton());
    await screen.findByRole('heading', { name: NAME });
    expect(
      await screen.findByText(`${opening.signIn.noPassword} ${opening.signIn.neverIn}`),
    ).toBeInTheDocument();
    expect(api.signIn).toHaveBeenCalledWith(ANA);
  });

  it('con contraseña y un ingreso, la ficha lo dice con su fecha', async () => {
    const api = fakeOpeningApi({
      signIn: () =>
        Promise.resolve(done({ hasPassword: true, lastSignInAt: '2027-01-12T15:00:00+00:00' })),
    });
    const user = userEvent.setup();
    showWith(fakeWorld(), api);
    await user.click(await nameButton());
    expect(
      await screen.findByText(/Ya creó su contraseña\. Entró por última vez el /),
    ).toBeVisible();
  });

  it('sin la función en el servidor, la ficha no dice nada de la contraseña y lo demás sigue', async () => {
    const api = fakeOpeningApi({ signIn: () => Promise.resolve(UNAVAILABLE) });
    const user = userEvent.setup();
    showWith(fakeWorld(), api);
    await user.click(await nameButton());
    await screen.findByRole('heading', { name: NAME });
    await waitFor(() => {
      expect(api.signIn).toHaveBeenCalled();
    });
    expect(screen.queryByText(opening.signIn.hasPassword, { exact: false })).toBeNull();
    expect(screen.queryByText(opening.signIn.noPassword, { exact: false })).toBeNull();
  });
});
