// @vitest-environment jsdom
// Avisos (D2). Lista de avisos del servidor, marcar como atendido y el camino a donde se arregla cada uno
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CommissionsApi } from '@/data/admin/commissions/api';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { RecountContext } from '@/features/shared/panels/panelStatus';
import { CourseAlertsAdminScreen } from './CourseAlertsAdminScreen';
import { fail, fakeApi, ok } from './courseAdminFakeApi';
import { fakeOpeningApi } from './people/openingFakeApi';
import { text } from './courseAdminState';
import {
  KNOWN_ALERT_KINDS,
  PLACELESS_KINDS,
  alertPlace,
  playbackBingeOf,
} from './courseAlertKinds';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const AT = '2027-03-10T12:00:00.000Z';
const ORDER = '44444444-4444-4444-8444-444444444444';
const SUBJECT = '55555555-5555-4555-8555-555555555555';
/** El detalle que deja detect_playback_binges. Solo ids y números */
const BINGE = {
  subject_id: SUBJECT,
  lessons_seen: 14,
  lessons_total: 20,
  window_hours: 24,
  rule: 'ratio',
};
const board = adminBoardText.alerts;

/** Deja ver a dónde llegó un enlace y qué llevaba */
function Where() {
  const { pathname, hash, state } = useLocation() as {
    pathname: string;
    hash: string;
    state: unknown;
  };
  return <p data-testid="donde">{`${pathname}${hash} ${JSON.stringify(state)}`}</p>;
}
function Address() {
  const { pathname, search } = useLocation();
  return <p data-testid="direccion">{`${pathname}${search}`}</p>;
}

const ALERT = (patch: object = {}) => ({
  id: 7,
  kind: 'device_switching',
  userId: '11111111-1111-4111-8111-111111111111',
  alias: 'Ana',
  email: 'ana@ejemplo.mx',
  detail: {},
  createdAt: AT,
  resolvedAt: null,
  ...patch,
});

describe('CourseAlertsAdminScreen', () => {
  it('lista el aviso con su explicación y el alumno', async () => {
    const api = fakeApi({ listAlerts: () => Promise.resolve(ok({ rows: [ALERT()], total: 1 })) });
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Cambia de dispositivo muy seguido')).toBeInTheDocument();
    expect(screen.getByText(/Ana, ana@ejemplo.mx/)).toBeInTheDocument();
  });

  it('todo tipo de aviso que escribe el servidor tiene su texto y dónde se arregla', () => {
    for (const kind of KNOWN_ALERT_KINDS) {
      expect(text.alerts.kinds[kind], kind).toBeTruthy();
      if (PLACELESS_KINDS.has(kind)) expect(alertPlace(kind), kind).toBeNull();
      else expect(alertPlace(kind), kind).not.toBeNull();
    }
    expect(alertPlace('otro_aviso')).toBeNull();
  });

  it('el aviso de consumo raro dice cuántas clases de qué curso y en cuántas horas, y lleva a la cuenta', async () => {
    const api = fakeApi({
      listAlerts: () =>
        Promise.resolve(ok({ rows: [ALERT({ kind: 'playback_binge', detail: BINGE })], total: 1 })),
      listSubjects: () =>
        Promise.resolve(
          ok([
            {
              id: SUBJECT,
              title: 'Fisiología',
              status: 'published',
              instructorId: null,
              instructorAlias: null,
            },
          ]),
        ),
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
        <Where />
      </MemoryRouter>,
    );
    expect(await screen.findByText(text.alerts.kinds.playback_binge ?? '')).toBeInTheDocument();
    expect(
      await screen.findByText('Vio 14 de 20 clases de Fisiología en 24 horas'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ana, ana@ejemplo.mx/)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: board.fix.person }));
    expect(screen.getByTestId('donde')).toHaveTextContent(panelsNav.paths.adminPeople);
    expect(screen.getByTestId('donde')).toHaveTextContent('"email":"ana@ejemplo.mx"');
  });

  it('si el curso no sale en la lista o la lista falla, el aviso de consumo raro dice un curso', async () => {
    const api = fakeApi({
      listAlerts: () =>
        Promise.resolve(
          ok({
            rows: [ALERT({ id: 1, kind: 'playback_binge', detail: { ...BINGE, window_hours: 1 } })],
            total: 1,
          }),
        ),
      listSubjects: () => Promise.resolve(fail('network')),
    });
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText('Vio 14 de 20 clases de un curso en 1 hora'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(api.listSubjects).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText(SUBJECT)).not.toBeInTheDocument();
  });

  it('otro tipo de aviso no lleva ese renglón aunque su detalle traiga los números, sin avisos de consumo raro no se leen los cursos, y un detalle incompleto no da renglón', async () => {
    const api = fakeApi({
      listAlerts: () =>
        Promise.resolve(
          ok({
            rows: [
              ALERT({ id: 1 }),
              ALERT({ id: 2, kind: 'course_refund_requested', detail: BINGE }),
            ],
            total: 2,
          }),
        ),
    });
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    await screen.findByText('Cambia de dispositivo muy seguido');
    expect(screen.queryByText(/^Vio \d+ de \d+ clases/)).not.toBeInTheDocument();
    expect(api.listSubjects).not.toHaveBeenCalled();
    expect(playbackBingeOf('playback_binge', { subject_id: SUBJECT, lessons_seen: 14 })).toBeNull();
    expect(playbackBingeOf('playback_binge', { ...BINGE, lessons_total: '20' })).toBeNull();
    expect(playbackBingeOf('device_switching', BINGE)).toBeNull();
    expect(playbackBingeOf('playback_binge', { ...BINGE, subject_id: 7 })).toEqual({
      subjectId: null,
      lessonsSeen: 14,
      lessonsTotal: 20,
      windowHours: 24,
    });
  });

  it('un aviso de una compra lleva a esa compra, y la orden no queda en la dirección', async () => {
    const api = fakeApi({
      listAlerts: () =>
        Promise.resolve(
          ok({
            rows: [ALERT({ kind: 'course_refund_requested', detail: { order_id: ORDER } })],
            total: 1,
          }),
        ),
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
        <Where />
      </MemoryRouter>,
    );
    const link = await screen.findByRole('link', { name: board.fix.sales });
    expect(link).toHaveAttribute('href', panelsNav.paths.adminSales);
    await user.click(link);
    expect(screen.getByTestId('donde')).toHaveTextContent(
      `${panelsNav.paths.adminSales} {"panelTarget":{"orderId":"${ORDER}"}}`,
    );
  });

  it('un aviso de dispositivos lleva a la cuenta de esa persona', async () => {
    const api = fakeApi({ listAlerts: () => Promise.resolve(ok({ rows: [ALERT()], total: 1 })) });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
        <Where />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('link', { name: board.fix.person }));
    const where = screen.getByTestId('donde');
    expect(where).toHaveTextContent(panelsNav.paths.adminPeople);
    expect(where).toHaveTextContent('"email":"ana@ejemplo.mx"');
  });

  it('en la tarjeta solo salen los primeros, cada uno con su camino, y un enlace a los demás', async () => {
    const rows = [1, 2, 3].map((id) => ALERT({ id, alias: `Alumno ${String(id)}` }));
    const api = fakeApi({ listAlerts: () => Promise.resolve(ok({ rows, total: 8 })) });
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} limit={2} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Alumno 2/)).toBeInTheDocument();
    expect(screen.queryByText(/Alumno 3/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: board.fix.person })).toHaveLength(2);
    expect(screen.getByRole('link', { name: board.more(6) })).toHaveAttribute(
      'href',
      panelsNav.paths.adminAlerts,
    );
  });

  it('un tipo de aviso que no conoce dice que no tiene descripción y deja el código en letra chica, y sin alumno solo va la fecha', async () => {
    const api = fakeApi({
      listAlerts: () =>
        Promise.resolve(
          ok({
            rows: [ALERT({ kind: 'otro_aviso', userId: null, alias: null, email: null })],
            total: 1,
          }),
        ),
    });
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Aviso sin descripción')).toBeInTheDocument();
    expect(screen.getByText('otro_aviso')).toBeInTheDocument();
    expect(screen.getByText(/^10 mar 2027, \d\d:\d\d$/)).toBeInTheDocument();
  });

  it('marca un aviso como atendido y recarga', async () => {
    let attended = false;
    const api = fakeApi({
      listAlerts: () =>
        Promise.resolve(ok(attended ? { rows: [], total: 0 } : { rows: [ALERT()], total: 1 })),
      attendAlert: () => {
        attended = true;
        return Promise.resolve(ok(true));
      },
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole('button', {
        name: 'Marcar como atendido el aviso Cambia de dispositivo muy seguido',
      }),
    );
    // Un clic no basta, porque atender no se deshace
    expect(api.attendAlert).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: text.alerts.attendConfirm.confirm }));
    await waitFor(() => {
      expect(api.attendAlert).toHaveBeenCalledWith(7);
    });
    expect(await screen.findByText('El aviso quedó atendido.')).toBeInTheDocument();
    expect(await screen.findByText('No hay avisos abiertos.')).toBeInTheDocument();
  });

  it('varios avisos del mismo tipo se atienden de una vez, con confirmación', async () => {
    const user = userEvent.setup();
    const many = [1, 2, 3].map((id) => ALERT({ id, kind: 'price_changed' }));
    const attendAlert = vi.fn((_id: number) => Promise.resolve(ok(true)));
    const listAlerts = vi
      .fn()
      .mockResolvedValueOnce(ok({ rows: many, total: 3 }))
      .mockResolvedValue(ok({ rows: [], total: 0 }));
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={fakeApi({ listAlerts, attendAlert })} />
      </MemoryRouter>,
    );
    const alertsText = text.alerts;
    await user.click(await screen.findByRole('button', { name: alertsText.attendMany(3) }));
    expect(attendAlert).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: alertsText.attendManyConfirm.confirm }));
    expect(await screen.findByText(alertsText.attendedMany(3))).toBeVisible();
    expect(attendAlert.mock.calls).toEqual([[1], [2], [3]]);
  });

  it('con tipos mezclados no ofrece atenderlos de una vez', async () => {
    const rows = [ALERT({ id: 1, kind: 'price_changed' }), ALERT({ id: 2 })];
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen
          api={fakeApi({ listAlerts: () => Promise.resolve(ok({ rows, total: 2 })) })}
        />
      </MemoryRouter>,
    );
    await screen.findByText(text.alerts.kinds.price_changed ?? '');
    expect(screen.queryByRole('button', { name: text.alerts.attendMany(2) })).toBeNull();
  });

  it('atender pide confirmar diciendo cuál aviso, y cancelar no lo atiende', async () => {
    const api = fakeApi({
      listAlerts: () => Promise.resolve(ok({ rows: [ALERT()], total: 1 })),
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    const attend = { name: text.alerts.attendFor(text.alerts.kinds.device_switching ?? '') };
    await user.click(await screen.findByRole('button', attend));
    const dialog = screen.getByRole('alertdialog', { name: text.alerts.attendConfirm.title });
    expect(dialog).toHaveFocus();
    expect(dialog).toHaveTextContent(text.alerts.kinds.device_switching ?? '');
    expect(dialog).toHaveTextContent('No se puede volver a abrir');
    await user.click(within(dialog).getByRole('button', { name: text.cancel }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    // Con Escape también se cierra, y el aviso sigue abierto
    await user.click(screen.getByRole('button', attend));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.attendAlert).not.toHaveBeenCalled();
    expect(screen.getByRole('button', attend)).toBeEnabled();
  });

  it('al atender uno le pide al tablero que cuente de nuevo, y si falla no', async () => {
    const recount = vi.fn();
    let calls = 0;
    const api = fakeApi({
      listAlerts: () => Promise.resolve(ok({ rows: [ALERT()], total: 1 })),
      attendAlert: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok(true));
      },
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <RecountContext value={recount}>
          <CourseAlertsAdminScreen api={api} />
        </RecountContext>
      </MemoryRouter>,
    );
    const attend = { name: text.alerts.attendFor(text.alerts.kinds.device_switching ?? '') };
    const yes = { name: text.alerts.attendConfirm.confirm };
    await user.click(await screen.findByRole('button', attend));
    await user.click(screen.getByRole('button', yes));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failed.network);
    expect(recount).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', attend));
    await user.click(screen.getByRole('button', yes));
    expect(await screen.findByText(text.alerts.attended)).toBeInTheDocument();
    expect(recount).toHaveBeenCalledTimes(1);
  });

  it('con los atendidos, no ofrece atenderlos otra vez', async () => {
    const api = fakeApi({
      listAlerts: () => Promise.resolve(ok({ rows: [ALERT({ resolvedAt: AT })], total: 1 })),
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    await user.click(await screen.findByLabelText('Mostrar también los atendidos'));
    await waitFor(() => {
      expect(api.listAlerts).toHaveBeenLastCalledWith({ includeResolved: true, page: 0 });
    });
    expect(await screen.findByText(/Atendido el/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Marcar como atendido/ })).not.toBeInTheDocument();
  });

  it.each(['commission_failed', 'commission_cut_blocked'])(
    'el aviso %s con orden deja repetir la comisión',
    async (kind) => {
      const api = fakeApi({
        listAlerts: () =>
          Promise.resolve(
            ok({
              rows: [
                ALERT({
                  kind,
                  userId: null,
                  alias: null,
                  email: null,
                  detail: { order_id: ORDER },
                }),
              ],
              total: 1,
            }),
          ),
      });
      const retryCommission = vi.fn(() => Promise.resolve(ok({ rowsAdded: 2 })));
      const user = userEvent.setup();
      render(
        <MemoryRouter>
          <CourseAlertsAdminScreen
            api={api}
            commissions={{ retryCommission } as unknown as CommissionsApi}
          />
        </MemoryRouter>,
      );
      await user.click(await screen.findByRole('button', { name: /Repetir la comisión/ }));
      await waitFor(() => {
        expect(retryCommission).toHaveBeenCalledWith(ORDER);
      });
      expect(await screen.findByText(/quedaron 2 renglones nuevos/)).toBeInTheDocument();
    },
  );

  it('un aviso de comisión sin id de orden no ofrece repetirla', async () => {
    const api = fakeApi({
      listAlerts: () =>
        Promise.resolve(ok({ rows: [ALERT({ kind: 'commission_failed', detail: {} })], total: 1 })),
    });
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    await screen.findByText(/No se pudo calcular una comisión/);
    expect(screen.queryByRole('button', { name: /Repetir la comisión/ })).not.toBeInTheDocument();
  });

  it('una falla de la lista se dice y se reintenta', async () => {
    let calls = 0;
    const api = fakeApi({
      listAlerts: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok({ rows: [], total: 0 }));
      },
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/No hubo conexión/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(await screen.findByText('No hay avisos abiertos.')).toBeInTheDocument();
  });
});

describe('CourseAlertsAdminScreen. Pestañas', () => {
  const { tabs, noticeHeading } = text.alerts;

  it('la primera cuenta los abiertos y la segunda trae el aviso para todos', async () => {
    const user = userEvent.setup();
    const notice = fakeOpeningApi();
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen
          api={fakeApi({ listAlerts: () => Promise.resolve(ok({ rows: [ALERT()], total: 3 })) })}
          notice={notice}
        />
      </MemoryRouter>,
    );
    const first = await screen.findByRole('tab', { name: new RegExp(`^${tabs.alerts}\\s*3`) });
    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(notice.readNotice).not.toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: tabs.notice }));
    expect(await screen.findByRole('region', { name: noticeHeading })).toBeInTheDocument();
    expect(notice.readNotice).toHaveBeenCalled();
  });

  it('la pestaña va en la dirección, así se puede enlazar al aviso y recargar sin perderla', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[`${panelsNav.paths.adminAlerts}?tab=aviso`]}>
        <CourseAlertsAdminScreen api={fakeApi()} notice={fakeOpeningApi()} />
        <Address />
      </MemoryRouter>,
    );
    expect(screen.getByRole('tab', { name: tabs.notice })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: tabs.alerts }));
    expect(screen.getByTestId('direccion')).toHaveTextContent(panelsNav.paths.adminAlerts);
    expect(screen.getByTestId('direccion').textContent).not.toContain('?');
    await user.click(screen.getByRole('tab', { name: tabs.notice }));
    expect(screen.getByTestId('direccion')).toHaveTextContent('?tab=aviso');
  });

  it('con limit es solo la lista, sin pestañas', async () => {
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={fakeApi()} limit={2} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(text.alerts.empty)).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).toBeNull();
  });
});

describe('CourseAlertsAdminScreen. Ver por grupo', () => {
  const groups = text.alerts.groups;
  const MIXED = [
    ALERT({ id: 1, kind: 'device_switching' }),
    ALERT({ id: 2, kind: 'course_refund_failed', alias: 'Beto', email: 'beto@ejemplo.mx' }),
    ALERT({ id: 3, kind: 'course_payment_mismatch', alias: 'Caro', email: 'caro@ejemplo.mx' }),
    ALERT({ id: 4, kind: 'commission_failed', alias: 'Dani', email: 'dani@ejemplo.mx' }),
    ALERT({ id: 5, kind: 'algo_nuevo', alias: 'Eli', email: 'eli@ejemplo.mx' }),
  ];
  const mount = (rows: object[] = MIXED, total = rows.length, limit?: number) => {
    const api = fakeApi({ listAlerts: () => Promise.resolve(ok({ rows, total })) });
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} {...(limit === undefined ? {} : { limit })} />
      </MemoryRouter>,
    );
    return { api, user: userEvent.setup() };
  };
  const chips = () => within(screen.getByRole('group', { name: groups.label }));
  /** El botón de un grupo con su cuenta, que va pegada al nombre */
  const chip = (name: string, count: number) =>
    chips().getByRole('button', { name: new RegExp(`^${name}\\s*${String(count)}$`) });
  const shown = () =>
    within(screen.getByRole('list', { name: text.alerts.title })).getAllByRole('listitem');

  it('cada grupo dice cuántos avisos tiene, y elegir uno deja solo los suyos', async () => {
    const { user } = mount();
    await screen.findByText(/Ana, ana@ejemplo.mx/);
    expect(chip(groups.all, 5)).toHaveAttribute('aria-pressed', 'true');
    expect(chip(groups.names.person, 1)).toBeVisible();
    expect(chip(groups.names.commissions, 1)).toBeVisible();
    expect(chip(groups.names.other, 1)).toBeVisible();
    await user.click(chip(groups.names.sales, 2));
    expect(shown()).toHaveLength(2);
    expect(screen.getByText(/Beto, beto@ejemplo.mx/)).toBeVisible();
    expect(screen.getByText(/Caro, caro@ejemplo.mx/)).toBeVisible();
    expect(screen.queryByText(/Ana, ana@ejemplo.mx/)).toBeNull();
    // Soltar el grupo o pedir todos regresa la lista entera
    await user.click(chip(groups.all, 5));
    expect(shown()).toHaveLength(5);
  });

  it('con avisos de un solo grupo no hay filtro, y en la tarjeta del tablero tampoco', async () => {
    mount([ALERT({ id: 1 }), ALERT({ id: 2, kind: 'device_releases' })]);
    await screen.findAllByText(/Ana, ana@ejemplo.mx/);
    expect(screen.queryByRole('group', { name: groups.label })).toBeNull();
    cleanup();
    mount(MIXED, MIXED.length, 3);
    await screen.findByText(/Ana, ana@ejemplo.mx/);
    expect(screen.queryByRole('group', { name: groups.label })).toBeNull();
  });

  it('si hay más avisos que los de la página, dice que las cuentas son de esta página', async () => {
    mount(MIXED, 40);
    await screen.findByText(/Ana, ana@ejemplo.mx/);
    expect(screen.getByText(groups.pageNote(5, 40))).toBeVisible();
    cleanup();
    mount(MIXED, 5);
    await screen.findByText(/Ana, ana@ejemplo.mx/);
    expect(screen.queryByText(groups.pageNote(5, 5))).toBeNull();
  });

  it('al atender el último aviso del grupo elegido se vuelven a ver todos', async () => {
    let rows = MIXED;
    const api = fakeApi({
      listAlerts: () => Promise.resolve(ok({ rows, total: rows.length })),
      attendAlert: () => {
        rows = rows.filter((row) => row.id !== 4);
        return Promise.resolve(ok(true));
      },
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    await screen.findByText(/Dani, dani@ejemplo.mx/);
    await user.click(chip(groups.names.commissions, 1));
    expect(shown()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /^Marcar como atendido el aviso/ }));
    await user.click(screen.getByRole('button', { name: text.alerts.attendConfirm.confirm }));
    expect(await screen.findByText(text.alerts.attended)).toBeVisible();
    await waitFor(() => {
      expect(shown()).toHaveLength(4);
    });
    expect(chip(groups.all, 4)).toHaveAttribute('aria-pressed', 'true');
  });
});
