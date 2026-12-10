// @vitest-environment jsdom
// Compras (D2). Lista con filtro por estado, incidentes visibles y sin botón de reembolso
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CourseOrdersAdminScreen } from './CourseOrdersAdminScreen';
import { fail, fakeApi, ok } from './courseAdminFakeApi';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const O1 = '11111111-1111-4111-8111-111111111111';
const AT = '2027-03-10T12:00:00.000Z';

const ORDER = (patch: object = {}) => ({
  id: O1,
  userId: '22222222-2222-4222-8222-222222222222',
  alias: 'Ana',
  email: 'ana@ejemplo.mx',
  kind: 'subject',
  title: 'Anatomía',
  listPriceMxn: 2.5,
  creditsAppliedMxn: 0,
  chargedMxn: 2.5,
  method: 'oxxo',
  status: 'paid',
  createdAt: AT,
  paidAt: AT,
  incidentCount: 0,
  ...patch,
});

describe('CourseOrdersAdminScreen', () => {
  it('muestra estado, método, monto, fecha y alumno de cada orden, sin botón de reembolso', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER(), ORDER({ id: 'x', status: 'refunded', method: null })], total: 2 })),
    });
    render(<CourseOrdersAdminScreen api={api} />);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByText('Ana')).toHaveLength(2);
    expect(within(table).getByText('Pagada')).toBeInTheDocument();
    expect(within(table).getByText('Reembolsada')).toBeInTheDocument();
    expect(within(table).getByText('OXXO')).toBeInTheDocument();
    expect(within(table).getByText('Sin método')).toBeInTheDocument();
    expect(within(table).getAllByText('Materia Anatomía')).toHaveLength(2);
    expect(within(table).getAllByText(/2\.50/)).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: /reembols/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Las devoluciones se hacen en su propia sección/)).toBeInTheDocument();
  });

  it('el filtro pide solo ese estado y vuelve a la primera página', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<CourseOrdersAdminScreen api={api} />);
    expect(await screen.findByText('No hay órdenes con ese estado.')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Estado de la orden'), 'disputed');
    await waitFor(() => { expect(api.listOrders).toHaveBeenLastCalledWith({ status: 'disputed', page: 0 }); },
    );
  });

  it('pagina con Siguiente cuando hay más de una página', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER()], total: 60 })),
    });
    const user = userEvent.setup();
    render(<CourseOrdersAdminScreen api={api} />);
    await screen.findByRole('table');
    await user.click(screen.getAllByRole('button', { name: 'Siguiente' }).at(0) as HTMLElement);
    await waitFor(() => { expect(api.listOrders).toHaveBeenLastCalledWith({ status: null, page: 1 }); });
  });

  it('muestra los incidentes de pago con su explicación', async () => {
    const api = fakeApi({
      listIncidents: () =>
        Promise.resolve(
          ok({
            rows: [
              {
                id: 1,
                orderId: O1,
                kind: 'duplicate_payment',
                detail: {},
                createdAt: AT,
                orderStatus: 'paid',
                alias: 'Ana',
              },
            ],
            total: 1,
          }),
        ),
    });
    render(<CourseOrdersAdminScreen api={api} />);
    const list = await screen.findByRole('list', { name: 'Incidentes de pago' });
    expect(within(list).getByText(/Segundo cobro de una orden ya pagada/)).toBeInTheDocument();
  });

  it('una falla se dice y se puede reintentar', async () => {
    let calls = 0;
    const api = fakeApi({
      listOrders: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok({ rows: [ORDER()], total: 1 }));
      },
    });
    const user = userEvent.setup();
    render(<CourseOrdersAdminScreen api={api} />);
    expect(await screen.findByText(/No hubo conexión con el servidor/)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Intentar de nuevo' }).at(0) as HTMLElement);
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('muestra el cargando mientras espera', () => {
    const api = fakeApi({ listOrders: () => new Promise(() => undefined) });
    render(<CourseOrdersAdminScreen api={api} />);
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  });
});
