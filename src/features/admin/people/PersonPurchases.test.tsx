// @vitest-environment jsdom
// Las compras en la ficha de una persona. Solo las de su cuenta, sin sumar cuando faltan, y el camino a Ventas
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FoundOrder, OrderSearchApi } from '@/data/admin/orders/types';
import { peopleLaneText } from '@/i18n/lanes/people';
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

  it('sin la función en el servidor lo dice', async () => {
    show(() => Promise.resolve({ ok: false, reason: 'unavailable' }));
    expect(await screen.findByText(copy.unavailable, { exact: false })).toBeVisible();
  });
});
