// @vitest-environment jsdom
// Avisos (D2). Lista de avisos del servidor y marcar como atendido
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CommissionsApi } from '@/data/admin/commissions/api';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { RecountContext } from '@/features/shared/panels/panelStatus';
import { CourseAlertsAdminScreen } from './CourseAlertsAdminScreen';
import { fail, fakeApi, ok } from './courseAdminFakeApi';
import { text } from './courseAdminState';
import { KNOWN_ALERT_KINDS } from './courseAlertKinds';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const AT = '2027-03-10T12:00:00.000Z';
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

  it('todo tipo de aviso que escribe el servidor tiene su texto', () => {
    for (const kind of KNOWN_ALERT_KINDS) {
      expect(text.alerts.kinds[kind], kind).toBeTruthy();
    }
  });

  it('un aviso de devolución trae el enlace a Ventas, donde se resuelve', async () => {
    const api = fakeApi({
      listAlerts: () =>
        Promise.resolve(ok({ rows: [ALERT({ kind: 'course_refund_requested' })], total: 1 })),
    });
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(text.alerts.kinds.course_refund_requested ?? ''),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: text.alerts.goRefunds })).toHaveAttribute(
      'href',
      panelsNav.paths.adminSales,
    );
  });

  it('un tipo de aviso que no conoce dice que no tiene descripción y deja el código en letra chica', async () => {
    const api = fakeApi({
      listAlerts: () =>
        Promise.resolve(
          ok({ rows: [ALERT({ kind: 'otro_aviso', userId: null, alias: null })], total: 1 }),
        ),
    });
    render(
      <MemoryRouter>
        <CourseAlertsAdminScreen api={api} />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Aviso sin descripción')).toBeInTheDocument();
    expect(screen.getByText('otro_aviso')).toBeInTheDocument();
    expect(screen.getByText(/Sin alumno/)).toBeInTheDocument();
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
    await waitFor(() => {
      expect(api.attendAlert).toHaveBeenCalledWith(7);
    });
    expect(await screen.findByText('El aviso quedó atendido.')).toBeInTheDocument();
    expect(await screen.findByText('No hay avisos abiertos.')).toBeInTheDocument();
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
    await user.click(await screen.findByRole('button', attend));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failed.network);
    expect(recount).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', attend));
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

  it('un aviso de comisión con orden deja repetir la comisión', async () => {
    const ORDER = '44444444-4444-4444-8444-444444444444';
    const api = fakeApi({
      listAlerts: () =>
        Promise.resolve(
          ok({
            rows: [
              ALERT({
                kind: 'commission_failed',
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
  });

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
