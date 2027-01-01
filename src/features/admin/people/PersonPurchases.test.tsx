// @vitest-environment jsdom
// Las compras en la ficha de una persona. Solo las de su cuenta, sin sumar cuando faltan, y el camino a Ventas
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMxn } from '@/data/admin/courses/money';
import type { FoundOrder, OrderSearchApi } from '@/data/admin/orders/types';
import { peopleLaneText } from '@/i18n/lanes/people';
import { text as courseAdminText } from '../courseAdminState';
import { ANA, person } from './peopleFakeWorld';
import { PersonPurchases } from './PersonPurchases';

const copy = peopleLaneText.purchases;

afterEach(cleanup);

const order = (patch: Partial<FoundOrder> = {}): FoundOrder => ({
  id: '11111111-1111-4111-8111-111111111111',
  userId: ANA,
  alias: 'alu',
  email: 'alumna@ejemplo.mx',
  kind: 'subject',
  title: 'Curso de prueba',
  listPriceMxn: 100,
  creditsAppliedMxn: 0,
  chargedMxn: 100,
  method: 'card',
  status: 'paid',
  createdAt: '2026-12-01T18:00:00Z',
  paidAt: '2026-12-01T18:05:00Z',
  incidentCount: 0,
  discountMxn: 0,
  provider: null,
  couponCode: null,
  checkoutId: null,
  expiresAt: null,
  ...patch,
});

function show(search: OrderSearchApi['search'], who = person()) {
  const api: OrderSearchApi = { search, detail: vi.fn<OrderSearchApi['detail']>() };
  render(
    <MemoryRouter>
      <PersonPurchases api={api} person={who} />
    </MemoryRouter>,
  );
}

const answer = (rows: FoundOrder[], total = rows.length) =>
  vi.fn<OrderSearchApi['search']>(() => Promise.resolve({ ok: true, value: { rows, total } }));

describe('PersonPurchases', () => {
  it('busca por su correo y deja fuera las de un correo parecido', async () => {
    const search = answer([
      order(),
      order({ id: 'otra', userId: 'otra-cuenta', title: 'Curso ajeno' }),
    ]);
    show(search);
    expect(await screen.findByText('Curso de prueba')).toBeVisible();
    expect(screen.queryByText('Curso ajeno')).toBeNull();
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ email: 'alumna@ejemplo.mx' }), {
      limit: 50,
      offset: 0,
    });
    expect(screen.getByRole('link', { name: /Ver en Ventas la compra de/ })).toBeVisible();
    expect(screen.getByText(/Cobrado en compras pagadas/)).toBeVisible();
  });

  it('si no llegaron todas, lo dice y no suma', async () => {
    show(answer([order()], 80));
    expect(await screen.findByText(copy.partial, { exact: false })).toBeVisible();
    expect(screen.queryByText(/Cobrado en compras pagadas/)).toBeNull();
  });

  it('sin correo no pregunta', () => {
    const search = answer([]);
    show(search, person({ email: null }));
    expect(screen.getByText(copy.noEmail, { exact: false })).toBeVisible();
    expect(search).not.toHaveBeenCalled();
  });

  it('una falla se dice y Reintentar pregunta otra vez', async () => {
    const search = answer([order()]);
    search.mockResolvedValueOnce({ ok: false, reason: 'network' });
    show(search);
    const user = userEvent.setup();
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.failed);
    await user.click(screen.getByRole('button', { name: peopleLaneText.retry }));
    expect(await screen.findByText('Curso de prueba')).toBeVisible();
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('si ninguna es suya entre las revisadas, no afirma que no tiene compras', async () => {
    show(answer([order({ userId: 'otra-cuenta' })], 80));
    expect(await screen.findByText(copy.noneShown)).toBeVisible();
    expect(screen.queryByText(copy.none)).toBeNull();
  });

  it('dice los créditos aplicados y distingue una pendiente de una sin terminar', async () => {
    const orders = courseAdminText.orders;
    show(
      answer([
        order({ chargedMxn: 0, creditsAppliedMxn: 100 }),
        order({ id: 'p', status: 'pending', method: 'card', title: 'Curso sin terminar' }),
        order({ id: 'o', status: 'pending', method: 'oxxo', title: 'Curso en ficha' }),
      ]),
    );
    expect(await screen.findByText(orders.credits(formatMxn(100)))).toBeVisible();
    expect(screen.getByText(orders.notCharged(formatMxn(100)))).toBeVisible();
    expect(screen.getByText(orders.unfinished)).toBeVisible();
    expect(screen.getByText(orders.toCharge(formatMxn(100)))).toBeVisible();
  });

  it('sin la función en el servidor lo dice', async () => {
    show(() => Promise.resolve({ ok: false, reason: 'unavailable' }));
    expect(await screen.findByText(copy.unavailable, { exact: false })).toBeVisible();
  });
});
