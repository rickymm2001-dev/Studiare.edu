// @vitest-environment jsdom
// Quién da un curso (D2), en la hoja del curso. Asignarlo, dejarlo con la administración, cambiarlo con confirmación y
// abrir la ficha de esa persona para crear su perfil
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminInstructor } from '@/data/admin/courses/courseAdminApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';

import { SubjectOwner } from './SubjectOwner';
import { fail, fakeApi } from './courseAdminFakeApi';
import { targetState } from './panelTarget';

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
    <MemoryRouter>
      <SubjectOwner api={api} subject={subject} instructors={instructors} onAssigned={onAssigned} />
      <Where />
    </MemoryRouter>,
  );
  return onAssigned;
}

/** A dónde mandó la pantalla, con lo que lleva consigo */
function Where() {
  const { pathname, hash, state } = useLocation() as {
    pathname: string;
    hash: string;
    state: unknown;
  };
  return <p data-testid="where">{JSON.stringify({ to: `${pathname}${hash}`, state })}</p>;
}

const select = () => screen.getByLabelText(copy.ownerLabelFor('Anatomía'));
const save = () => screen.getByRole('button', { name: copy.assignFor('Anatomía') });

describe('SubjectOwner', () => {
  it('ofrece a quienes tienen el rol, con el actual elegido, y sin cambios pide elegir a otra persona', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    show(api, OWNED);
    expect(select()).toHaveValue(I1);
    expect(
      within(select())
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([copy.choose, 'Dra. Pérez', 'Dr. Luna']);
    await user.click(save());
    expect(await screen.findByText(copy.pickFirst)).toBeInTheDocument();
    expect(api.assignSubjectInstructor).not.toHaveBeenCalled();
  });

  it('Crear perfil abre la ficha de quien está elegido. Sin nadie elegido lo pide, y sin instructores lo dice', async () => {
    const user = userEvent.setup();
    const create = () => user.click(screen.getByRole('button', { name: copy.createProfile }));
    show(fakeApi(), SUBJECT, []);
    expect(select()).toHaveAccessibleDescription(copy.listEmpty);
    await create();
    expect(await screen.findByText(copy.profileNeedsOwner)).toBeInTheDocument();
    cleanup();
    show(fakeApi());
    await user.selectOptions(select(), U2);
    await create();
    expect(screen.getByTestId('where')).toHaveTextContent(
      JSON.stringify({
        to: panelsNav.paths.adminPeople,
        state: targetState({
          person: { userId: U2, email: 'luna@ejemplo.mx', alias: 'Dr. Luna' },
          instructorFile: true,
        }),
      }),
    );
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
    expect(onAssigned).toHaveBeenCalledTimes(1);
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
    expect(onAssigned).toHaveBeenCalledTimes(1);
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
    expect(onAssigned).toHaveBeenCalledTimes(1);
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
