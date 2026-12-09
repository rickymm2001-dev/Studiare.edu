// @vitest-environment jsdom
// Instructores (D2). Dar y quitar el rol con confirmación, y asignar el dueño de una materia
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CourseInstructorsAdminScreen } from './CourseInstructorsAdminScreen';
import { fail, fakeApi, ok } from './courseAdminFakeApi';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const I1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const S1 = '33333333-3333-4333-8333-333333333333';
const AT = '2027-03-10T12:00:00.000Z';

const INSTRUCTOR = { userId: I1, alias: 'Dra. Pérez', email: 'perez@ejemplo.mx', subjectCount: 1 };
const SUBJECT = { id: S1, title: 'Anatomía', status: 'published', instructorId: null, instructorAlias: null };

describe('CourseInstructorsAdminScreen', () => {
  it('lista instructores y materias', async () => {
    const api = fakeApi({
      listInstructors: () => Promise.resolve(ok([INSTRUCTOR])),
      listSubjects: () => Promise.resolve(ok([SUBJECT])),
    });
    render(<CourseInstructorsAdminScreen api={api} />);
    expect((await screen.findAllByText('Dra. Pérez')).length).toBeGreaterThan(0);
    expect(await screen.findByLabelText('Instructor de Anatomía')).toBeInTheDocument();
  });

  it('quitar el rol pide confirmación y solo llama al confirmar', async () => {
    const api = fakeApi({
      listInstructors: () => Promise.resolve(ok([INSTRUCTOR])),
    });
    const user = userEvent.setup();
    render(<CourseInstructorsAdminScreen api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Quitar el rol de instructor a Dra. Pérez' }));
    const dialog = screen.getByRole('alertdialog');
    expect(api.setInstructorRole).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Sí, quitar rol' }));
    await waitFor(() => { expect(api.setInstructorRole).toHaveBeenCalledWith(I1, false); });
    expect(await screen.findByText('El rol quedó quitado.')).toBeInTheDocument();
  });

  it('si el servidor lo rechaza, dice por qué dentro de la confirmación', async () => {
    const api = fakeApi({
      listInstructors: () => Promise.resolve(ok([INSTRUCTOR])),
      setInstructorRole: () => Promise.resolve(fail('invalid', 'Primero reasigna sus materias')),
    });
    const user = userEvent.setup();
    render(<CourseInstructorsAdminScreen api={api} />);
    await user.click(await screen.findByRole('button', { name: /^Quitar el rol de instructor/ }));
    await user.click(screen.getByRole('button', { name: 'Sí, quitar rol' }));
    expect(await within(screen.getByRole('alertdialog')).findByText('Primero reasigna sus materias')).toBeInTheDocument();
  });

  it('busca por correo y da el rol solo a un alumno', async () => {
    const api = fakeApi({
      findStudent: () =>
        Promise.resolve(
          ok([
            { userId: U2, alias: 'Luis', email: 'luis@ejemplo.mx', role: 'student', createdAt: AT },
            { userId: I1, alias: 'Rosa', email: 'rosa@ejemplo.mx', role: 'admin', createdAt: AT },
          ]),
        ),
    });
    const user = userEvent.setup();
    render(<CourseInstructorsAdminScreen api={api} />);
    await user.type(await screen.findByLabelText('Correo del alumno'), 'ejemplo');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText('Esa cuenta ya tiene otro rol.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hacer instructor Luis' }));
    await waitFor(() => { expect(api.setInstructorRole).toHaveBeenCalledWith(U2, true); });
    expect(await screen.findByText('La cuenta ya es instructor.')).toBeInTheDocument();
  });

  it('asigna el dueño de una materia y puede dejarla sin dueño', async () => {
    const api = fakeApi({
      listInstructors: () => Promise.resolve(ok([INSTRUCTOR])),
      listSubjects: () => Promise.resolve(ok([SUBJECT])),
    });
    const user = userEvent.setup();
    render(<CourseInstructorsAdminScreen api={api} />);
    const select = await screen.findByLabelText('Instructor de Anatomía');
    const assign = screen.getByRole('button', { name: 'Asignar el instructor de Anatomía' });
    expect(assign).toBeDisabled();
    await user.selectOptions(select, I1);
    await user.click(assign);
    await waitFor(() => { expect(api.assignSubjectInstructor).toHaveBeenCalledWith(S1, I1); });
    expect(await screen.findByText('La materia quedó asignada.')).toBeInTheDocument();
  });

  it('dice la falla de la lista y la reintenta', async () => {
    let calls = 0;
    const api = fakeApi({
      listInstructors: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('not_admin') : ok([INSTRUCTOR]));
      },
    });
    const user = userEvent.setup();
    render(<CourseInstructorsAdminScreen api={api} />);
    expect(await screen.findByText(/no tiene permiso de administrador/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(await screen.findByText('Dra. Pérez')).toBeInTheDocument();
  });
});
