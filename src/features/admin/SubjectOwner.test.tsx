// @vitest-environment jsdom
// Quién da un curso (D2), en la hoja del curso. Asignarlo, dejarlo con la administración y cambiarlo con confirmación
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminInstructor } from '@/data/admin/courses/courseAdminApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';

import { SubjectOwner } from './SubjectOwner';
import { fail, fakeApi } from './courseAdminFakeApi';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const copy = panelsLaneText.courseAdmin.instructors;
const I1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const S1 = '33333333-3333-4333-8333-333333333333';

const INSTRUCTOR: AdminInstructor = {
  userId: I1,
  alias: 'Dra. Pérez',
  email: 'perez@ejemplo.mx',
  subjectCount: 1,
};
const OTHER: AdminInstructor = {
  userId: U2,
  alias: 'Dr. Luna',
  email: 'luna@ejemplo.mx',
  subjectCount: 0,
};
const SUBJECT = { id: S1, title: 'Anatomía', instructorId: null, instructorAlias: null };
const OWNED = { ...SUBJECT, instructorId: I1, instructorAlias: 'Dra. Pérez' };

function show(
  api: CourseAdminApi,
  subject: typeof SUBJECT | typeof OWNED = SUBJECT,
  instructors: AdminInstructor[] = [INSTRUCTOR, OTHER],
) {
  const onAssigned = vi.fn();
  render(
    <SubjectOwner api={api} subject={subject} instructors={instructors} onAssigned={onAssigned} />,
    { wrapper: MemoryRouter },
  );
  return onAssigned;
}

const select = () => screen.getByLabelText(copy.ownerLabelFor('Anatomía'));
const save = () => screen.getByRole('button', { name: copy.assignFor('Anatomía') });

describe('SubjectOwner', () => {
  it('ofrece a quienes tienen el rol, con el actual elegido, y sin cambios no hay nada que guardar', () => {
    show(fakeApi(), OWNED);
    expect(select()).toHaveValue(I1);
    expect(
      within(select())
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([copy.noOwner, 'Dra. Pérez', 'Dr. Luna']);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('sin instructores lo dice, y el botón lleva a nombrar uno. Con un cambio a medias manda Guardar', async () => {
    const user = userEvent.setup();
    const toPeople = () => screen.queryByRole('link', { name: copy.name });
    show(fakeApi(), SUBJECT, []);
    expect(select()).toHaveAccessibleDescription(copy.listEmpty);
    expect(toPeople()).toHaveAttribute('href', panelsNav.paths.adminPeople);
    cleanup();
    show(fakeApi());
    expect(toPeople()).toBeInTheDocument();
    await user.selectOptions(select(), I1);
    expect(toPeople()).not.toBeInTheDocument();
  });

  it('asigna a un curso sin instructor de una vez y avisa quién quedó', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    const onAssigned = show(api);
    await user.selectOptions(select(), I1);
    await user.click(save());
    await waitFor(() => {
      expect(api.assignSubjectInstructor).toHaveBeenCalledWith(S1, I1);
    });
    expect(await screen.findByText(copy.assigned)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onAssigned).toHaveBeenCalledWith({ id: I1, alias: 'Dra. Pérez' });
  });

  it('cambiar de instructor pide confirmación y el aviso sale en el mismo curso', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    const onAssigned = show(api, OWNED);
    await user.selectOptions(select(), U2);
    await user.click(save());
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(copy.reassignBody('Anatomía', 'Dra. Pérez', 'Dr. Luna'));
    expect(api.assignSubjectInstructor).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: copy.reassignConfirm }));
    await waitFor(() => {
      expect(api.assignSubjectInstructor).toHaveBeenCalledWith(S1, U2);
    });
    expect(await screen.findByText(copy.assigned)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onAssigned).toHaveBeenCalledWith({ id: U2, alias: 'Dr. Luna' });
  });

  it('el curso se puede dejar con la administración, también con confirmación', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    const onAssigned = show(api, OWNED);
    await user.selectOptions(select(), '');
    await user.click(save());
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      copy.reassignBody('Anatomía', 'Dra. Pérez', copy.noOwnerShort),
    );
    await user.click(within(dialog).getByRole('button', { name: copy.reassignConfirm }));
    await waitFor(() => {
      expect(api.assignSubjectInstructor).toHaveBeenCalledWith(S1, null);
    });
    expect(onAssigned).toHaveBeenCalledWith(null);
  });

  it('Cancelar no cambia nada y deja elegir otra vez', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    const onAssigned = show(api, OWNED);
    await user.selectOptions(select(), U2);
    await user.click(save());
    expect(select()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: panelsLaneText.courseAdmin.cancel }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(select()).toBeEnabled();
    expect(api.assignSubjectInstructor).not.toHaveBeenCalled();
    expect(onAssigned).not.toHaveBeenCalled();
  });

  it('si el servidor lo rechaza, dice por qué, dentro de la confirmación si la había', async () => {
    const api = fakeApi({
      assignSubjectInstructor: () =>
        Promise.resolve(fail('invalid', 'Esa cuenta no es instructor')),
    });
    const user = userEvent.setup();
    const onAssigned = show(api, OWNED);
    await user.selectOptions(select(), U2);
    await user.click(save());
    await user.click(screen.getByRole('button', { name: copy.reassignConfirm }));
    expect(
      await within(screen.getByRole('alertdialog')).findByText('Esa cuenta no es instructor'),
    ).toHaveAttribute('role', 'alert');
    cleanup();

    show(api, SUBJECT);
    await user.selectOptions(select(), I1);
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('Esa cuenta no es instructor');
    expect(onAssigned).not.toHaveBeenCalled();
  });
});
