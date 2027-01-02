// @vitest-environment jsdom
// Accesos a mano (D2), dentro de la tarjeta de una persona. Ver sus accesos, dar y quitar con confirmación y motivo, con
// datos inyectados
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { peopleLaneText } from '@/i18n/lanes/people';
import { stubViewport } from '@/ui/hooks/stubViewport';

import { endOfDayIso, usualEnd } from './courseAdminDates';
import { StudentAccess } from './StudentAccess';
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

const admin = panelsLaneText.courseAdmin;
const copy = admin.access;
const STUDENT = { userId: U1, alias: 'Ana' };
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

/** Los accesos de Ana, como salen en su tarjeta de Personas */
const show = (api: CourseAdminApi) => render(<StudentAccess api={api} student={STUDENT} />);
/** El formulario vive en un cajón que abre Dar acceso */
const openForm = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: copy.giveTitle }));
  return screen.findByRole('dialog', { name: copy.giveTitle });
};
const revokeButton = (what: string) =>
  screen.findByRole('button', { name: copy.revokeFor(`${admin.scopes.subject} ${what}`) });

describe('StudentAccess', () => {
  it('lee los accesos de esa persona, y una falla se dice y se reintenta', async () => {
    let calls = 0;
    const api = fakeApi({
      listUserAccess: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('not_admin') : ok([GRANT()]));
      },
    });
    const user = userEvent.setup();
    show(api);
    expect(await screen.findByRole('alert')).toHaveTextContent(admin.failed.not_admin);
    await user.click(screen.getByRole('button', { name: admin.retry }));
    expect(await revokeButton('Anatomía')).toBeInTheDocument();
    expect(api.listUserAccess).toHaveBeenCalledTimes(2);
    expect(api.listUserAccess).toHaveBeenLastCalledWith(U1);
  });

  it('muestra los accesos con origen y estado, y vacío cuando no hay', async () => {
    const api = fakeApi({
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
    show(api);
    const table = await screen.findByRole('table');
    expect(within(table).getByText(`${admin.scopes.subject} Anatomía`)).toBeInTheDocument();
    expect(within(table).getByText(copy.allTools)).toBeInTheDocument();
    expect(within(table).getByText(admin.sources.manual)).toBeInTheDocument();
    expect(within(table).getByText(admin.sources.purchase)).toBeInTheDocument();
    expect(within(table).getByText(admin.accessStates.active)).toBeInTheDocument();
    expect(within(table).getByText(admin.accessStates.expired)).toBeInTheDocument();
    // Solo lo vigente o por empezar se puede quitar
    expect(within(table).getAllByRole('button', { name: /^Quitar el acceso/ })).toHaveLength(1);
  });

  it('en el teléfono los accesos son tarjetas con el botón de quitar a la vista', async () => {
    stubViewport('narrow');
    const api = fakeApi({
      listUserAccess: () => Promise.resolve(ok([GRANT()])),
    });
    show(api);
    const list = await screen.findByRole('list', { name: copy.grantsTitle });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(list).getByRole('button', { name: /^Quitar el acceso/ })).toBeInTheDocument();
  });

  it('un acceso de compra no se quita, dice que se quita con una devolución', async () => {
    const api = fakeApi({
      listUserAccess: () =>
        Promise.resolve(
          ok([
            GRANT({ id: S1, source: 'purchase', title: 'Fisiología' }),
            GRANT({ title: 'Anatomía' }),
          ]),
        ),
    });
    show(api);
    const table = await screen.findByRole('table');
    expect(within(table).getByText(admin.sources.purchase)).toBeInTheDocument();
    expect(within(table).getByText(copy.revokeByRefund)).toBeInTheDocument();
    expect(
      within(table).queryByRole('button', {
        name: copy.revokeFor(`${admin.scopes.subject} Fisiología`),
      }),
    ).toBeNull();
    // El acceso a mano sí se puede quitar
    expect(within(table).getAllByRole('button', { name: /^Quitar el acceso/ })).toHaveLength(1);
    // Sin la sanción prendida no hay botón para quitarlo sin devolución
    expect(within(table).queryByRole('button', { name: /^Quitar por sanción/ })).toBeNull();
  });

  it('con la sanción prendida, un acceso de compra vigente se quita sin devolución, con aviso y motivo', async () => {
    const sanction = peopleLaneText.sanction.revoke;
    const api = fakeApi({
      listUserAccess: () =>
        Promise.resolve(
          ok([
            GRANT({ id: S1, source: 'purchase', title: 'Fisiología' }),
            GRANT({
              id: U1,
              source: 'purchase',
              title: 'Histología',
              state: 'revoked',
              revokedAt: AT,
            }),
            GRANT({ title: 'Anatomía' }),
          ]),
        ),
    });
    const sanctionRevoke = vi.fn(() => Promise.resolve({ ok: true as const, value: true }));
    const onChanged = vi.fn();
    const user = userEvent.setup();
    render(
      <StudentAccess
        api={api}
        student={STUDENT}
        onChanged={onChanged}
        sanctionRevoke={sanctionRevoke}
      />,
    );
    const table = await screen.findByRole('table');
    // Solo el de compra que sigue vigente. Ni el ya quitado ni el que se dio a mano
    expect(within(table).getAllByRole('button', { name: /^Quitar por sanción/ })).toHaveLength(1);
    await user.click(
      within(table).getByRole('button', {
        name: sanction.buttonFor(`${admin.scopes.subject} Fisiología`),
      }),
    );
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(sanction.title);
    expect(dialog).toHaveTextContent('no se le devuelve el dinero');
    expect(dialog).toHaveTextContent('La compra sigue registrada como pagada');
    // Sin motivo no se quita nada
    await user.click(within(dialog).getByRole('button', { name: sanction.confirm }));
    expect(await within(dialog).findByText(sanction.reasonNeeded)).toBeVisible();
    expect(sanctionRevoke).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(sanction.reasonLabel), ' Subió las clases ');
    await user.click(within(dialog).getByRole('button', { name: sanction.confirm }));
    expect(await screen.findByText(sanction.done)).toBeVisible();
    expect(sanctionRevoke).toHaveBeenCalledWith(S1, 'Subió las clases');
    // No pasa por el botón de siempre, y la lista y el historial se leen otra vez
    expect(api.revokeAccess).not.toHaveBeenCalled();
    expect(api.listUserAccess).toHaveBeenCalledTimes(2);
    expect(onChanged).toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('si el servidor no deja quitar por sanción, se dice por qué y el acceso sigue', async () => {
    const sanction = peopleLaneText.sanction.revoke;
    const api = fakeApi({
      listUserAccess: () =>
        Promise.resolve(ok([GRANT({ id: S1, source: 'purchase', title: 'Fisiología' })])),
    });
    const sanctionRevoke = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'sanction_revoke_disabled' as const }),
    );
    const user = userEvent.setup();
    render(<StudentAccess api={api} student={STUDENT} sanctionRevoke={sanctionRevoke} />);
    await user.click(await screen.findByRole('button', { name: /^Quitar por sanción/ }));
    const dialog = screen.getByRole('alertdialog');
    await user.type(within(dialog).getByLabelText(sanction.reasonLabel), 'Grabó la pantalla');
    await user.click(within(dialog).getByRole('button', { name: sanction.confirm }));
    expect(await screen.findByText(peopleLaneText.failures.sanction_revoke_disabled)).toBeVisible();
    expect(api.listUserAccess).toHaveBeenCalledTimes(1);
  });

  it('el campo del motivo avisa que no se escriban nombres ni correos', async () => {
    const api = fakeApi({
      listUserAccess: () => Promise.resolve(ok([GRANT()])),
    });
    const user = userEvent.setup();
    show(api);
    await user.click(await screen.findByRole('button', { name: /^Quitar el acceso/ }));
    expect(screen.getByText(/No escribas nombres ni correos/)).toBeInTheDocument();
  });

  it('una persona sin accesos dice que no tiene', async () => {
    const api = fakeApi();
    show(api);
    expect(await screen.findByText(copy.grantsEmpty)).toBeInTheDocument();
  });

  it('quitar pide confirmación y motivo, y no llama hasta confirmar', async () => {
    const api = fakeApi({
      listUserAccess: () => Promise.resolve(ok([GRANT()])),
    });
    const user = userEvent.setup();
    show(api);
    await user.click(await revokeButton('Anatomía'));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveFocus();
    // Dice a quién se le quita y qué deja de ver
    expect(dialog).toHaveTextContent(
      copy.revokeConfirmBody(`${admin.scopes.subject} Anatomía`, 'Ana'),
    );
    expect(api.revokeAccess).not.toHaveBeenCalled();
    // Sin motivo no se quita
    await user.click(within(dialog).getByRole('button', { name: copy.revokeConfirm }));
    expect(await within(dialog).findByText(copy.revokeReasonNeeded)).toBeInTheDocument();
    expect(api.revokeAccess).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(copy.revokeReasonLabel), 'Pidió la baja');
    await user.click(within(dialog).getByRole('button', { name: copy.revokeConfirm }));
    await waitFor(() => {
      expect(api.revokeAccess).toHaveBeenCalledWith(G1, 'Pidió la baja');
    });
    expect(await screen.findByText(copy.revoked)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('Cancelar y Escape cierran la confirmación sin quitar', async () => {
    const api = fakeApi({
      listUserAccess: () => Promise.resolve(ok([GRANT()])),
    });
    const user = userEvent.setup();
    show(api);
    await user.click(await screen.findByRole('button', { name: /^Quitar el acceso/ }));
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
    const api = fakeApi();
    const user = userEvent.setup();
    show(api);
    await openForm(user);
    await user.selectOptions(await screen.findByLabelText(copy.scopeLabel), 'tools');
    // Ya sale puesta a seis meses, y sin fecha no se da
    expect(screen.getByLabelText(copy.endsLabel)).toHaveValue(usualEnd());
    await user.clear(screen.getByLabelText(copy.endsLabel));
    await user.click(screen.getByRole('button', { name: copy.giveButton }));
    expect(await screen.findByText(copy.endsNeeded)).toBeInTheDocument();
    expect(api.giveAccess).not.toHaveBeenCalled();
    const year = new Date().getFullYear() + 1;
    await user.type(screen.getByLabelText(copy.endsLabel), `${String(year)}-06-15`);
    await user.type(screen.getByLabelText(copy.noteLabel), 'cortesía');
    await user.click(screen.getByRole('button', { name: copy.giveButton }));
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
    expect(await screen.findByText(copy.given('Ana', copy.theTools))).toBeInTheDocument();
    // El cajón se cierra, y al abrirlo otra vez está listo para el siguiente, con la fecha de siempre
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await openForm(user);
    expect(screen.getByLabelText(copy.endsLabel)).toHaveValue(usualEnd());
  });

  it('sin marcar Avisarle por correo no manda ninguno, y la casilla nace apagada', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    show(api);
    await openForm(user);
    await user.selectOptions(await screen.findByLabelText(copy.scopeLabel), 'tools');
    expect(screen.getByRole('checkbox', { name: copy.notifyLabel })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: copy.giveButton }));
    expect(await screen.findByText(copy.given('Ana', copy.theTools))).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.notifyAccess).not.toHaveBeenCalled();
  });

  it('con Avisarle por correo confirma antes que se manda un correo a 1 persona, y hasta entonces no hace nada', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    show(api);
    await openForm(user);
    await user.selectOptions(await screen.findByLabelText(copy.scopeLabel), 'tools');
    await user.click(screen.getByRole('checkbox', { name: copy.notifyLabel }));
    await user.click(screen.getByRole('button', { name: copy.giveButton }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(copy.notifyConfirmBody('Ana'));
    expect(dialog).toHaveTextContent(/se va a enviar un correo a 1 persona, Ana/);
    expect(api.giveAccess).not.toHaveBeenCalled();
    expect(api.notifyAccess).not.toHaveBeenCalled();
    // Cancelar no da el acceso ni manda nada
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.giveAccess).not.toHaveBeenCalled();
    // Al confirmar da el acceso y avisa de ese mismo acceso
    await user.click(screen.getByRole('button', { name: copy.giveButton }));
    await user.click(screen.getByRole('button', { name: copy.notifyConfirm }));
    expect(
      await screen.findByText(`${copy.given('Ana', copy.theTools)} ${copy.notified}`),
    ).toBeInTheDocument();
    expect(api.giveAccess).toHaveBeenCalledTimes(1);
    expect(api.notifyAccess).toHaveBeenCalledTimes(1);
    expect(api.notifyAccess).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001');
    // La casilla vuelve a quedar apagada para el siguiente
    await openForm(user);
    expect(screen.getByRole('checkbox', { name: copy.notifyLabel })).not.toBeChecked();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('si el correo no se pudo mandar, dice que el acceso sí quedó', async () => {
    const api = fakeApi({
      notifyAccess: () => Promise.resolve(ok({ sent: false, reason: 'delivery_off' })),
    });
    const user = userEvent.setup();
    show(api);
    await openForm(user);
    await user.selectOptions(await screen.findByLabelText(copy.scopeLabel), 'tools');
    await user.click(screen.getByRole('checkbox', { name: copy.notifyLabel }));
    await user.click(screen.getByRole('button', { name: copy.giveButton }));
    await user.click(screen.getByRole('button', { name: copy.notifyConfirm }));
    expect(
      await screen.findByText(
        `${copy.given('Ana', copy.theTools)} ${copy.notNotified.delivery_off}`,
      ),
    ).toBeInTheDocument();
    expect(api.giveAccess).toHaveBeenCalledTimes(1);
  });

  it('el aviso de un correo en cola sigue siendo cierto si ese tipo está en pausa', () => {
    // La ficha no sabe si course_access_granted está en pausa, así que lo dice para los dos casos
    expect(copy.notified).toMatch(/en pausa/);
  });

  it('si el acceso no se pudo dar, no se manda ningún correo', async () => {
    const api = fakeApi({ giveAccess: () => Promise.resolve(fail('network')) });
    const user = userEvent.setup();
    show(api);
    await openForm(user);
    await user.selectOptions(await screen.findByLabelText(copy.scopeLabel), 'tools');
    await user.click(screen.getByRole('checkbox', { name: copy.notifyLabel }));
    await user.click(screen.getByRole('button', { name: copy.giveButton }));
    await user.click(screen.getByRole('button', { name: copy.notifyConfirm }));
    expect(await screen.findByText(/No hubo conexión/)).toBeInTheDocument();
    expect(api.notifyAccess).not.toHaveBeenCalled();
  });

  it('el curso se acorta a una unidad y a una clase, y solo con el curso lo abre completo', async () => {
    const api = fakeApi({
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
    show(api);
    await openForm(user);
    await user.selectOptions(await screen.findByLabelText(copy.subjectLabel), S1);
    await screen.findByLabelText(copy.blockLabel);
    await user.click(screen.getByRole('button', { name: copy.giveButton }));
    await waitFor(() => {
      expect(api.giveAccess).toHaveBeenLastCalledWith(
        expect.objectContaining({ scope: 'subject', targetId: S1 }),
      );
    });
    // El aviso dice a quién y a qué
    expect(await screen.findByText(copy.given('Ana', 'Anatomía'))).toBeInTheDocument();
    // Otra vez, ahora hasta una clase
    await openForm(user);
    await user.selectOptions(await screen.findByLabelText(copy.subjectLabel), S1);
    await user.selectOptions(
      await screen.findByLabelText(copy.blockLabel),
      'b0000000-0000-4000-8000-000000000001',
    );
    await user.selectOptions(
      await screen.findByLabelText(copy.lessonLabel),
      'c0000000-0000-4000-8000-000000000001',
    );
    await user.click(screen.getByRole('button', { name: copy.giveButton }));
    await waitFor(() => {
      expect(api.giveAccess).toHaveBeenCalledTimes(2);
    });
    expect(api.giveAccess).toHaveBeenLastCalledWith(
      expect.objectContaining({
        scope: 'lesson',
        targetId: 'c0000000-0000-4000-8000-000000000001',
        endsAt: endOfDayIso(usualEnd()),
      }),
    );
    expect(
      await screen.findByText(copy.given('Ana', copy.partOf('Mediastino', 'Anatomía'))),
    ).toBeInTheDocument();
  });

  it('sin elegir el curso no se da', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    show(api);
    await openForm(user);
    await user.click(await screen.findByRole('button', { name: copy.giveButton }));
    expect(await screen.findAllByText(copy.targetNeeded)).not.toHaveLength(0);
    expect(api.giveAccess).not.toHaveBeenCalled();
  });
});
