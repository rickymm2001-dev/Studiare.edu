// @vitest-environment jsdom
// Accesos a mano (D2). Buscar, ver accesos, dar y quitar con confirmación y motivo, con datos inyectados
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { stubViewport } from '@/ui/hooks/stubViewport';

import { CourseAccessAdminScreen } from './CourseAccessAdminScreen';
import { fail, fakeApi, ok } from './courseAdminFakeApi';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const U1 = '11111111-1111-4111-8111-111111111111';
const G1 = '22222222-2222-4222-8222-222222222222';
const S1 = '33333333-3333-4333-8333-333333333333';
const AT = '2027-03-10T12:00:00.000Z';

const STUDENT = {
  userId: U1,
  alias: 'Ana',
  email: 'ana@ejemplo.mx',
  role: 'student',
  createdAt: AT,
};
const GRANT = (patch: object = {}) => ({
  id: G1,
  scope: 'subject',
  title: 'Anatomía',
  source: 'manual',
  state: 'active',
  startsAt: AT,
  endsAt: AT,
  createdAt: AT,
  note: 'prueba',
  revokedAt: null,
  revokeReason: null,
  ...patch,
});

async function findAna(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Correo del alumno'), 'ana@');
  await user.click(screen.getByRole('button', { name: 'Buscar' }));
  await user.click(await screen.findByRole('button', { name: 'Elegir Ana' }));
}

describe('CourseAccessAdminScreen', () => {
  it('no busca con menos de tres letras y avisa si no hay alumnos', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    const search = screen.getByRole('button', { name: 'Buscar' });
    expect(search).toBeDisabled();
    await user.type(screen.getByLabelText('Correo del alumno'), 'zzz');
    await user.click(search);
    expect(await screen.findByText('No hay alumnos con ese correo.')).toBeInTheDocument();
    expect(api.findStudent).toHaveBeenCalledWith('zzz');
  });

  it('muestra una falla de la búsqueda con su texto', async () => {
    const api = fakeApi({ findStudent: () => Promise.resolve(fail('not_admin')) });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await user.type(screen.getByLabelText('Correo del alumno'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no tiene permiso de administrador');
  });

  it('muestra los accesos con origen y estado, y vacío cuando no hay', async () => {
    const api = fakeApi({
      findStudent: () => Promise.resolve(ok([STUDENT])),
      listUserAccess: () =>
        Promise.resolve(
          ok([
            GRANT(),
            GRANT({ id: S1, scope: 'tools', title: null, source: 'purchase', state: 'expired' }),
            GRANT({
              id: 'x',
              title: 'Bioquímica',
              state: 'revoked',
              revokedAt: AT,
              source: 'migration',
            }),
          ]),
        ),
    });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await findAna(user);
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Materia Anatomía')).toBeInTheDocument();
    expect(within(table).getByText('Herramientas de estudio')).toBeInTheDocument();
    expect(within(table).getByText('A mano')).toBeInTheDocument();
    expect(within(table).getByText('Compra')).toBeInTheDocument();
    expect(within(table).getByText('Vigente')).toBeInTheDocument();
    expect(within(table).getByText('Vencido')).toBeInTheDocument();
    // Solo lo vigente o por empezar se puede quitar
    expect(within(table).getAllByRole('button', { name: /^Quitar el acceso/ })).toHaveLength(1);
  });

  it('en el teléfono los accesos son tarjetas con el botón de quitar a la vista', async () => {
    stubViewport('narrow');
    const api = fakeApi({
      findStudent: () => Promise.resolve(ok([STUDENT])),
      listUserAccess: () => Promise.resolve(ok([GRANT()])),
    });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await findAna(user);
    const list = await screen.findByRole('list', { name: /Accesos/ });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(list).getByRole('button', { name: /^Quitar el acceso/ })).toBeInTheDocument();
  });

  it('un acceso de compra no se quita, dice que se quita con una devolución', async () => {
    const api = fakeApi({
      findStudent: () => Promise.resolve(ok([STUDENT])),
      listUserAccess: () =>
        Promise.resolve(
          ok([
            GRANT({ id: S1, source: 'purchase', title: 'Fisiología' }),
            GRANT({ title: 'Anatomía' }),
          ]),
        ),
    });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await findAna(user);
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Compra')).toBeInTheDocument();
    expect(within(table).getByText('Se quita con una devolución')).toBeInTheDocument();
    expect(
      within(table).queryByRole('button', { name: 'Quitar el acceso a Materia Fisiología' }),
    ).toBeNull();
    // El acceso a mano sí se puede quitar
    expect(within(table).getAllByRole('button', { name: /^Quitar el acceso/ })).toHaveLength(1);
  });

  it('el campo del motivo avisa que no se escriban nombres ni correos', async () => {
    const api = fakeApi({
      findStudent: () => Promise.resolve(ok([STUDENT])),
      listUserAccess: () => Promise.resolve(ok([GRANT()])),
    });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await findAna(user);
    await user.click(await screen.findByRole('button', { name: /^Quitar el acceso/ }));
    expect(screen.getByText(/No escribas nombres ni correos/)).toBeInTheDocument();
  });

  it('un alumno sin accesos dice que no tiene', async () => {
    const api = fakeApi({ findStudent: () => Promise.resolve(ok([STUDENT])) });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await findAna(user);
    expect(await screen.findByText('Este alumno todavía no tiene accesos.')).toBeInTheDocument();
  });

  it('quitar pide confirmación y motivo, y no llama hasta confirmar', async () => {
    const api = fakeApi({
      findStudent: () => Promise.resolve(ok([STUDENT])),
      listUserAccess: () => Promise.resolve(ok([GRANT()])),
    });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await findAna(user);
    await user.click(
      await screen.findByRole('button', { name: 'Quitar el acceso a Materia Anatomía' }),
    );
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveFocus();
    expect(api.revokeAccess).not.toHaveBeenCalled();
    // Sin motivo no se quita
    await user.click(within(dialog).getByRole('button', { name: 'Sí, quitar acceso' }));
    expect(
      await within(dialog).findByText('Escribe el motivo, de 3 a 300 letras.'),
    ).toBeInTheDocument();
    expect(api.revokeAccess).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText('Motivo'), 'Pidió la baja');
    await user.click(within(dialog).getByRole('button', { name: 'Sí, quitar acceso' }));
    await waitFor(() => {
      expect(api.revokeAccess).toHaveBeenCalledWith(G1, 'Pidió la baja');
    });
    expect(await screen.findByText('El acceso quedó quitado.')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('Cancelar y Escape cierran la confirmación sin quitar', async () => {
    const api = fakeApi({
      findStudent: () => Promise.resolve(ok([STUDENT])),
      listUserAccess: () => Promise.resolve(ok([GRANT()])),
    });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await findAna(user);
    await user.click(await screen.findByRole('button', { name: /^Quitar el acceso/ }));
    expect(screen.getByText(/^Alumno elegido/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    // El foco vuelve al botón que abrió la confirmación
    expect(screen.getByRole('button', { name: /^Quitar el acceso/ })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /^Quitar el acceso/ }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.revokeAccess).not.toHaveBeenCalled();
  });

  it('da acceso a las herramientas con fecha futura y nota', async () => {
    const api = fakeApi({ findStudent: () => Promise.resolve(ok([STUDENT])) });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await findAna(user);
    await user.selectOptions(await screen.findByLabelText('Qué se abre'), 'tools');
    // Sin fecha no se da
    await user.click(screen.getByRole('button', { name: 'Dar acceso' }));
    expect(await screen.findByText('Elige una fecha futura.')).toBeInTheDocument();
    expect(api.giveAccess).not.toHaveBeenCalled();
    const year = new Date().getFullYear() + 1;
    await user.type(screen.getByLabelText('Fecha en que termina'), `${String(year)}-06-15`);
    await user.type(screen.getByLabelText('Nota'), 'cortesía');
    await user.click(screen.getByRole('button', { name: 'Dar acceso' }));
    await waitFor(() => {
      expect(api.giveAccess).toHaveBeenCalledTimes(1);
    });
    expect(api.giveAccess).toHaveBeenCalledWith({
      userId: U1,
      scope: 'tools',
      targetId: null,
      endsAt: `${String(year)}-06-16T05:59:59.000Z`,
      note: 'cortesía',
    });
    expect(await screen.findByText('El acceso quedó dado.')).toBeInTheDocument();
  });

  it('para una clase pide materia, bloque y clase en cascada', async () => {
    const api = fakeApi({
      findStudent: () => Promise.resolve(ok([STUDENT])),
      listSubjects: () =>
        Promise.resolve(
          ok([
            {
              id: S1,
              title: 'Anatomía',
              status: 'published',
              instructorId: null,
              instructorAlias: null,
            },
          ]),
        ),
      listBlocks: () =>
        Promise.resolve(
          ok([{ id: 'b0000000-0000-4000-8000-000000000001', title: 'Tórax', status: 'published' }]),
        ),
      listLessons: () =>
        Promise.resolve(
          ok([
            {
              id: 'c0000000-0000-4000-8000-000000000001',
              title: 'Mediastino',
              status: 'published',
            },
          ]),
        ),
    });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await findAna(user);
    await user.selectOptions(await screen.findByLabelText('Qué se abre'), 'lesson');
    await user.selectOptions(await screen.findByLabelText('Materia'), S1);
    await user.selectOptions(
      await screen.findByLabelText('Bloque'),
      'b0000000-0000-4000-8000-000000000001',
    );
    await user.selectOptions(
      await screen.findByLabelText('Clase'),
      'c0000000-0000-4000-8000-000000000001',
    );
    const year = new Date().getFullYear() + 1;
    await user.type(screen.getByLabelText('Fecha en que termina'), `${String(year)}-01-10`);
    await user.click(screen.getByRole('button', { name: 'Dar acceso' }));
    await waitFor(() => {
      expect(api.giveAccess).toHaveBeenCalledTimes(1);
    });
    expect(api.giveAccess).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: 'lesson',
        targetId: 'c0000000-0000-4000-8000-000000000001',
      }),
    );
  });

  it('una clase sin elegir no se da', async () => {
    const api = fakeApi({ findStudent: () => Promise.resolve(ok([STUDENT])) });
    const user = userEvent.setup();
    render(<CourseAccessAdminScreen api={api} />);
    await findAna(user);
    await user.click(await screen.findByRole('button', { name: 'Dar acceso' }));
    expect(await screen.findAllByText('Elige qué se abre.')).not.toHaveLength(0);
    expect(api.giveAccess).not.toHaveBeenCalled();
  });
});
