// @vitest-environment jsdom
// El detalle de una compra, el CSV del buscador, volver a consultar el pago de una compra pendiente y lo que pasa cuando
// el servidor todavía no tiene el buscador (la migración 20270121000003 sin aplicar). Lo demás de Compras está en
// OrdersSection.test.tsx
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { PaymentRecheck, PaymentRecheckResult } from '@/data/admin/orders/paymentRecheck';
import {
  NO_ORDER_FILTERS,
  type FoundOrder,
  type OrderDetail,
  type OrderSearchApi,
} from '@/data/admin/orders/types';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { stubViewport } from '@/ui/hooks/stubViewport';

import { OrderDetailPanel } from './OrderDetail';
import { OrdersSection } from './OrdersSection';
import { showDate } from './courseAdminDates';
import { fail, fakeApi, ok } from './courseAdminFakeApi';
import { downloadTextFile } from './downloadTextFile';
import { AT, DETAIL, FOUND, O1, ORDER, U1, fakeSearch, oldServer } from './orderSearchFakes';

vi.mock('./downloadTextFile', () => ({ downloadTextFile: vi.fn() }));

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
  vi.mocked(downloadTextFile).mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const copy = panelsLaneText.courseAdmin.orders;
const search = copy.search;
const labels = copy.detail;
const desk = panelsLaneText.courseAdmin.salesDesk;
const refundText = commerceLaneText.refunds.admin;

describe('bajar el resultado a CSV', () => {
  it('baja todas las compras de la búsqueda, no solo la página que se ve', async () => {
    const rows = [FOUND(), FOUND({ id: 'x', alias: 'Beto', email: 'beto@ejemplo.mx' })];
    const found = fakeSearch({
      search: (_filters, page) =>
        Promise.resolve(ok({ rows: page.limit === 25 ? rows.slice(0, 1) : rows, total: 2 })),
    });
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />, { wrapper: MemoryRouter });
    await screen.findByRole('table');
    await user.selectOptions(screen.getByLabelText(search.statusLabel), 'paid');
    await waitFor(() => {
      expect(found.search).toHaveBeenCalledTimes(2);
    });
    await user.click(await screen.findByRole('button', { name: copy.exportCsv.button }));
    expect(await screen.findByText(copy.exportCsv.done(2))).toBeInTheDocument();
    expect(found.search).toHaveBeenLastCalledWith(
      { ...NO_ORDER_FILTERS, status: 'paid' },
      { limit: 1000, offset: 0 },
    );
    expect(downloadTextFile).toHaveBeenCalledTimes(1);
    const [filename, content, type] = vi.mocked(downloadTextFile).mock.calls[0] ?? [];
    expect(filename).toMatch(/^compras-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(type).toBe('text/csv');
    expect(content?.split('\r\n')).toHaveLength(4);
    expect(content).toContain('"beto@ejemplo.mx"');
  });

  it('si no se puede armar lo dice y no baja nada', async () => {
    const found = fakeSearch({
      search: (_filters, page) =>
        Promise.resolve(page.limit === 25 ? ok({ rows: [FOUND()], total: 1 }) : fail('network')),
    });
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={found} />, { wrapper: MemoryRouter });
    await user.click(await screen.findByRole('button', { name: copy.exportCsv.button }));
    expect(await screen.findByText(/No hubo conexión con el servidor/)).toBeInTheDocument();
    expect(downloadTextFile).not.toHaveBeenCalled();
  });

  it('sin resultados no hay qué bajar', async () => {
    render(<OrdersSection api={fakeApi()} searchApi={fakeSearch()} />, { wrapper: MemoryRouter });
    await screen.findByText(copy.emptyAll);
    expect(screen.queryByRole('button', { name: copy.exportCsv.button })).not.toBeInTheDocument();
  });
});

describe('el detalle de una compra', () => {
  function Where() {
    const location = useLocation();
    return (
      <output data-testid="where">
        {location.pathname}
        {location.search}
        {location.hash}|{JSON.stringify(location.state)}
      </output>
    );
  }

  const open = async (found: ReturnType<typeof fakeSearch>) => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[panelsNav.paths.adminSales]}>
        <OrdersSection api={fakeApi()} searchApi={found} />
        <Where />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole('button', { name: labels.openFor('Anatomía', 'Ana') }),
    );
    const region = await screen.findByRole('region', { name: labels.regionLabel('Anatomía') });
    return { user, region };
  };

  const one = (detail: OrderSearchApi['detail'], row: FoundOrder = FOUND()) =>
    fakeSearch({ search: () => Promise.resolve(ok({ rows: [row], total: 1 })), detail });

  it('muestra qué se compró, el monto, el cupón, la pasarela, las fechas y el acceso', async () => {
    const found = one(() => Promise.resolve(ok(DETAIL())));
    const { region } = await open(found);
    expect(found.detail).toHaveBeenCalledWith(O1);
    const inside = within(region);
    expect(await inside.findByText('Clase de prueba')).toBeInTheDocument();
    expect(inside.getByText('Unidad de prueba')).toBeInTheDocument();
    expect(inside.getByText('Curso de prueba')).toBeInTheDocument();
    expect(inside.getByText(labels.months(12))).toBeInTheDocument();
    expect(inside.getByText('MXN')).toBeInTheDocument();
    expect(inside.getByText('PRUEBA')).toBeInTheDocument();
    expect(inside.getByText(/^\$2\.00$/)).toBeInTheDocument();
    expect(inside.getByText(/^\$0\.50$/)).toBeInTheDocument();
    expect(inside.getByText(copy.methods.card)).toBeInTheDocument();
    expect(inside.getByText('Stripe')).toBeInTheDocument();
    expect(inside.getByText('pi_prueba')).toBeInTheDocument();
    expect(inside.getByText('cs_test_prueba')).toBeInTheDocument();
    expect(inside.getByText(O1)).toBeInTheDocument();
    expect(inside.getByText(labels.created)).toBeInTheDocument();
    expect(inside.getByText(labels.paid)).toBeInTheDocument();
    expect(inside.getByText(labels.accessStates.active)).toBeInTheDocument();
    expect(inside.getByText(labels.accessUntil)).toBeInTheDocument();
    expect(inside.getByText(labels.refundNone)).toBeInTheDocument();
    expect(inside.queryByRole('alert')).not.toBeInTheDocument();
    // Solo se lee. Dentro del detalle no hay ningún botón
    expect(inside.queryByRole('button')).not.toBeInTheDocument();
  });

  it('una compra que cubrieron los créditos no manda a buscar nada en la pasarela', async () => {
    const found = one(() => Promise.resolve(ok(DETAIL({ chargedMxn: 0, creditsAppliedMxn: 2.5 }))));
    const { region } = await open(found);
    const inside = within(region);
    expect(await inside.findByText(copy.creditsMethod)).toBeInTheDocument();
    expect(inside.queryByText(copy.methods.card)).toBeNull();
    expect(inside.queryByText(labels.provider)).toBeNull();
    expect(inside.queryByText(labels.sessionId)).toBeNull();
  });

  it('una hija del carrito dice lo que se cobró por todo el carrito', async () => {
    const checkoutId = '33333333-3333-4333-8333-333333333333';
    const found = one(() =>
      Promise.resolve(ok(DETAIL({ checkoutId, checkoutItems: 2, checkoutChargedMxn: 7 }))),
    );
    const { region } = await open(found);
    expect(await within(region).findByText(labels.cartCharged(2))).toBeInTheDocument();
    expect(within(region).getByText(/^\$7\.00$/)).toBeInTheDocument();
    expect(within(region).getByText(checkoutId)).toBeInTheDocument();
  });

  it('una pagada que no dejó acceso se dice como alerta', async () => {
    const found = one(() => Promise.resolve(ok(DETAIL({ access: null }))));
    const { region } = await open(found);
    expect(await within(region).findByRole('alert')).toHaveTextContent(labels.accessMissing);
  });

  it('una pendiente sin acceso no alarma, y un plan dice que su acceso va por suscripción', async () => {
    const found = fakeSearch({
      search: () =>
        Promise.resolve(
          ok({ rows: [FOUND(), FOUND({ id: 'x', title: 'Plan', alias: 'Beto' })], total: 2 }),
        ),
      detail: (id) =>
        Promise.resolve(
          ok(
            id === O1
              ? DETAIL({ status: 'pending', paidAt: null, access: null, paymentIntentId: null })
              : DETAIL({ kind: 'plan', access: null }),
          ),
        ),
    });
    const { user, region } = await open(found);
    expect(await within(region).findByText(labels.accessNone)).toBeInTheDocument();
    expect(within(region).getByText(labels.notPaid)).toBeInTheDocument();
    expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
    // Nada se cobró todavía, así que el detalle dice Por cobrar, igual que su renglón, y el identificador que falta no sale
    expect(within(region).getByText(copy.unfinished)).toBeVisible();
    expect(within(region).queryByText(labels.paymentId)).toBeNull();
    // Se cierra el cajón y se abre la otra
    await user.click(screen.getByRole('button', { name: labels.close }));
    await user.click(screen.getByRole('button', { name: labels.openFor('Plan', 'Beto') }));
    const plan = await screen.findByRole('region', { name: labels.regionLabel('Plan') });
    expect(await within(plan).findByText(labels.accessByPlan)).toBeInTheDocument();
    expect(screen.getAllByRole('region', { name: /^Detalle de la compra/ })).toHaveLength(1);
  });

  it('con devolución, reversa y disputa lo dice, con el acceso quitado', async () => {
    const found = one(
      () =>
        Promise.resolve(
          ok(
            DETAIL({
              status: 'refunded',
              access: {
                id: '44444444-4444-4444-8444-444444444444',
                scope: 'lesson',
                startsAt: AT,
                endsAt: '2028-03-10T12:00:00.000Z',
                state: 'revoked',
                revokedAt: AT,
                revokeReason: 'refund',
              },
              refund: {
                status: 'refunded',
                payout: 'stripe',
                isException: true,
                requestedAt: AT,
                resolvedAt: AT,
                stripeRefundId: 're_prueba',
                transferReference: null,
                transferredAt: null,
              },
              reversal: { reason: 'refund', createdAt: AT },
              dispute: { kind: 'opened', createdAt: AT },
            }),
          ),
        ),
      FOUND({ status: 'refunded' }),
    );
    const { region } = await open(found);
    const inside = within(region);
    expect(await inside.findByText(labels.accessStates.revoked)).toBeInTheDocument();
    expect(inside.getByText(/Por devolución$/)).toBeInTheDocument();
    expect(inside.getByText(`Devuelta. ${labels.refundException}`)).toBeInTheDocument();
    expect(inside.getByText('Reembolso a la tarjeta')).toBeInTheDocument();
    expect(inside.getByText('re_prueba')).toBeInTheDocument();
    expect(inside.getByText(/^Se devolvió el dinero\./)).toBeInTheDocument();
    expect(inside.getByText(/^Abierta\./)).toBeInTheDocument();
    expect(inside.queryByText(labels.refundNone)).not.toBeInTheDocument();
  });

  it('el enlace a Personas lleva la cuenta en el estado de la navegación, nunca en la dirección', async () => {
    const found = one(() => Promise.resolve(ok(DETAIL())));
    const { user, region } = await open(found);
    const link = within(region).getByRole('link', { name: labels.personFor('Ana') });
    expect(link).toHaveAttribute('href', panelsNav.paths.adminPeople);
    await user.click(link);
    const where = screen.getByTestId('where').textContent;
    expect(where.startsWith(`${panelsNav.paths.adminPeople}|`)).toBe(true);
    expect(JSON.parse(where.slice(where.indexOf('|') + 1))).toEqual({
      panelTarget: { person: { userId: U1, email: 'ana@ejemplo.mx', alias: 'Ana' } },
    });
  });

  it('se cierra con su botón', async () => {
    const found = one(() => Promise.resolve(ok(DETAIL())));
    const { user } = await open(found);
    expect(screen.getByRole('dialog', { name: labels.title })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: labels.close }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('region', { name: /^Detalle de la compra/ })).not.toBeInTheDocument();
  });

  it('una pagada sin solicitud se puede devolver con su motivo, y lleva a Por resolver', async () => {
    const refundOrder = {
      openException: vi.fn(() => Promise.resolve({ ok: true as const, value: { ok: true } })),
      onDone: vi.fn(),
      onSeeToSolve: vi.fn(),
    };
    const user = userEvent.setup();
    const mountWith = (detail: OrderDetail) =>
      render(
        <MemoryRouter>
          <OrderDetailPanel
            order={FOUND()}
            load={() => Promise.resolve(ok(detail))}
            refundOrder={refundOrder}
          />
        </MemoryRouter>,
      );
    const plan = mountWith(DETAIL({ kind: 'plan' }));
    await screen.findByText(labels.refundNone);
    expect(screen.queryByRole('button', { name: desk.refundOrder.button })).toBeNull();
    plan.unmount();
    mountWith(DETAIL());
    await user.click(await screen.findByRole('button', { name: desk.refundOrder.button }));
    const open = screen.getByRole('button', { name: refundText.exceptionOpen });
    expect(open).toBeDisabled();
    await user.type(screen.getByLabelText(refundText.exceptionNote), 'Cobro doble');
    await user.click(open);
    expect(refundOrder.openException).toHaveBeenCalledWith(O1, 'Cobro doble');
    expect(await screen.findByText(refundText.exceptionDone)).toBeInTheDocument();
    expect(refundOrder.onDone).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: desk.refundOrder.seeToSolve }));
    expect(refundOrder.onSeeToSolve).toHaveBeenCalledTimes(1);
  });

  it('si el detalle falla lo dice y se puede reintentar, y si la compra ya no existe también', async () => {
    let calls = 0;
    const found = one(() => {
      calls += 1;
      return Promise.resolve(calls === 1 ? fail('network') : ok(null));
    });
    const { user, region } = await open(found);
    expect(await within(region).findByText(/No hubo conexión con el servidor/)).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Intentar de nuevo' }));
    expect(await within(region).findByText(labels.missing)).toBeInTheDocument();
  });
});

describe('volver a consultar el pago de una compra pendiente', () => {
  const CHECKOUT = '33333333-3333-4333-8333-333333333333';
  const recheckCopy = labels.recheck;
  const failed = panelsLaneText.courseAdmin.failed;
  const PENDING = (patch: Partial<OrderDetail> = {}) =>
    DETAIL({
      status: 'pending',
      paidAt: null,
      access: null,
      paymentIntentId: null,
      checkoutId: CHECKOUT,
      checkoutItems: 1,
      checkoutChargedMxn: 2,
      ...patch,
    });
  const answers = (result: PaymentRecheckResult) =>
    vi.fn<PaymentRecheck>(() => Promise.resolve(result));

  /** El detalle solo, con la consulta inyectada. Cada lectura del detalle regresa la siguiente de la lista */
  const mount = (recheck: PaymentRecheck, details: (OrderDetail | null)[] = [PENDING()]) => {
    let reads = 0;
    const load = vi.fn<OrderSearchApi['detail']>(() => {
      const value = details[Math.min(reads, details.length - 1)] ?? null;
      reads += 1;
      return Promise.resolve(ok(value));
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <OrderDetailPanel order={FOUND({ status: 'pending' })} load={load} recheck={recheck} />
      </MemoryRouter>,
    );
    return { user, load };
  };
  const ask = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: recheckCopy.button }));
    const dialog = await screen.findByRole('alertdialog', { name: recheckCopy.confirmTitle });
    await user.click(within(dialog).getByRole('button', { name: recheckCopy.confirm }));
  };

  it.each(['expired', 'failed', 'canceled'] as const)(
    'una compra cerrada (%s) también se puede consultar, y explica que el acceso no se da solo',
    async (status) => {
      const recheck = answers({ ok: true, status: 'needs_review', expiresAt: null });
      const { user, load } = mount(recheck, [PENDING({ status })]);
      expect(await screen.findByText(recheckCopy.closedHint)).toBeInTheDocument();
      expect(screen.getByText(recheckCopy.closedTitle)).toBeInTheDocument();
      expect(screen.queryByText(recheckCopy.title)).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: recheckCopy.button }));
      const dialog = await screen.findByRole('alertdialog', { name: recheckCopy.confirmTitle });
      expect(dialog).toHaveAccessibleDescription(recheckCopy.closedConfirmBody);
      await user.click(within(dialog).getByRole('button', { name: recheckCopy.confirm }));
      expect(await screen.findByRole('status')).toHaveTextContent(
        recheckCopy.outcomes.needs_review,
      );
      expect(recheck).toHaveBeenCalledWith(CHECKOUT);
      // Se vuelve a leer el detalle, donde ya sale el aviso de pago
      await waitFor(() => {
        expect(load).toHaveBeenCalledTimes(2);
      });
    },
  );

  it.each(['refunded', 'disputed'] as const)(
    'una compra devuelta o en disputa (%s) no ofrece la consulta',
    async (status) => {
      mount(answers({ ok: true, status: 'closed', expiresAt: null }), [PENDING({ status })]);
      expect(await screen.findByText(labels.accessNone)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: recheckCopy.button })).not.toBeInTheDocument();
    },
  );

  it('el botón no sale en una compra sin carrito ni en una pagada', async () => {
    const rows = [
      FOUND({ status: 'pending', title: 'Del carrito' }),
      FOUND({ id: 'b', status: 'pending', title: 'Sin carrito' }),
      FOUND({ id: 'c', title: 'Pagada' }),
    ];
    const found = fakeSearch({
      search: () => Promise.resolve(ok({ rows, total: rows.length })),
      detail: (id) =>
        Promise.resolve(
          ok(
            id === O1
              ? PENDING()
              : id === 'b'
                ? PENDING({ checkoutId: null, checkoutItems: null, checkoutChargedMxn: null })
                : DETAIL({ checkoutId: CHECKOUT, checkoutItems: 1, checkoutChargedMxn: 2 }),
          ),
        ),
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <OrdersSection api={fakeApi()} searchApi={found} />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole('button', { name: labels.openFor('Del carrito', 'Ana') }),
    );
    const cart = await screen.findByRole('region', { name: labels.regionLabel('Del carrito') });
    expect(
      await within(cart).findByRole('button', { name: recheckCopy.button }),
    ).toBeInTheDocument();
    expect(within(cart).getByText(recheckCopy.hint)).toBeInTheDocument();
    // Sin oprimir nada no hay confirmación ni respuesta
    expect(within(cart).queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(within(cart).queryByRole('status')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: labels.close }));
    await user.click(screen.getByRole('button', { name: labels.openFor('Sin carrito', 'Ana') }));
    const single = await screen.findByRole('region', { name: labels.regionLabel('Sin carrito') });
    expect(await within(single).findByText(labels.accessNone)).toBeInTheDocument();
    expect(within(single).queryByRole('button')).not.toBeInTheDocument();
    expect(within(single).queryByText(recheckCopy.title)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: labels.close }));
    await user.click(screen.getByRole('button', { name: labels.openFor('Pagada', 'Ana') }));
    const paid = await screen.findByRole('region', { name: labels.regionLabel('Pagada') });
    expect(await within(paid).findByText(labels.accessStates.active)).toBeInTheDocument();
    expect(within(paid).queryByRole('button')).not.toBeInTheDocument();
  });

  it('pide una confirmación corta, y cancelar no consulta nada', async () => {
    const recheck = answers({ ok: true, status: 'paid', expiresAt: null });
    const { user, load } = mount(recheck);
    const button = await screen.findByRole('button', { name: recheckCopy.button });
    await user.click(button);
    const dialog = await screen.findByRole('alertdialog', { name: recheckCopy.confirmTitle });
    expect(dialog).toHaveAccessibleDescription(recheckCopy.confirmBody);
    expect(recheck).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(recheck).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(1);
    // El foco vuelve al botón que abrió la confirmación
    expect(button).toHaveFocus();
  });

  it('si ya estaba pagada en la pasarela lo dice y vuelve a leer el detalle', async () => {
    const recheck = answers({ ok: true, status: 'paid', expiresAt: null });
    const { user, load } = mount(recheck, [PENDING(), DETAIL({ checkoutId: CHECKOUT })]);
    await ask(user);
    expect(await screen.findByRole('status')).toHaveTextContent(recheckCopy.outcomes.paid);
    expect(recheck).toHaveBeenCalledTimes(1);
    expect(recheck).toHaveBeenCalledWith(CHECKOUT);
    await waitFor(() => {
      expect(load).toHaveBeenCalledTimes(2);
    });
    // Ya pagada, el botón se va y el texto de la respuesta se queda
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: recheckCopy.button })).not.toBeInTheDocument();
    });
    expect(screen.getByText(labels.accessStates.active)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(recheckCopy.outcomes.paid);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it.each([
    ['already_paid', true],
    ['closed', true],
    ['amount_mismatch', true],
    ['needs_review', true],
    ['not_found', true],
    ['still_pending', false],
    ['no_reference', false],
  ] as const)('con %s dice su texto', async (status, reloads) => {
    const recheck = answers({ ok: true, status, expiresAt: null });
    const { user, load } = mount(recheck);
    await ask(user);
    expect(await screen.findByRole('status')).toHaveTextContent(recheckCopy.outcomes[status]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(load).toHaveBeenCalledTimes(reloads ? 2 : 1);
    });
    expect(recheck).toHaveBeenCalledTimes(1);
  });

  it('una que sigue pendiente dice cuándo vence, si el servidor lo sabe', async () => {
    const expiresAt = '2027-03-12T18:00:00.000Z';
    const recheck = answers({ ok: true, status: 'still_pending', expiresAt });
    const { user, load } = mount(recheck);
    await ask(user);
    expect(await screen.findByRole('status')).toHaveTextContent(
      recheckCopy.stillPendingUntil(showDate(expiresAt)),
    );
    // Sigue pendiente, así que se puede volver a consultar
    expect(screen.getByRole('button', { name: recheckCopy.button })).toBeEnabled();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('si la herramienta todavía no está en el servidor lo dice, y no manda a revisar el internet', async () => {
    const recheck = answers({ ok: false, reason: 'unavailable' });
    const { user, load } = mount(recheck);
    await ask(user);
    const note = await screen.findByRole('status');
    expect(note).toHaveTextContent(recheckCopy.unavailable);
    expect(note).not.toHaveTextContent(/internet/i);
    expect(note).toHaveTextContent(/No es un problema de tu conexión/);
    expect(screen.queryByText(failed.network)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['provider', recheckCopy.provider],
    ['network', recheckCopy.unreachable],
    ['unauthorized', failed.no_session],
    ['forbidden', failed.not_admin],
    ['failed', failed.unknown],
  ] as const)('si falla con %s lo dice como alerta y deja reintentar', async (reason, message) => {
    const recheck = answers({ ok: false, reason });
    const { user, load } = mount(recheck);
    await ask(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: recheckCopy.button })).toBeEnabled();
    expect(load).toHaveBeenCalledTimes(1);
    // Volver a consultar quita el texto anterior
    await user.click(screen.getByRole('button', { name: recheckCopy.button }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('mientras consulta no deja consultar dos veces', async () => {
    let finish: (result: PaymentRecheckResult) => void = () => undefined;
    const recheck = vi.fn<PaymentRecheck>(
      () =>
        new Promise<PaymentRecheckResult>((resolve) => {
          finish = resolve;
        }),
    );
    const { user } = mount(recheck);
    await ask(user);
    const busy = await screen.findByRole('button', { name: recheckCopy.busy });
    expect(busy).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: recheckCopy.button })).toBeDisabled();
    await user.click(busy);
    expect(recheck).toHaveBeenCalledTimes(1);
    finish({ ok: true, status: 'still_pending', expiresAt: null });
    expect(await screen.findByRole('status')).toHaveTextContent(recheckCopy.outcomes.still_pending);
    expect(screen.getByRole('button', { name: recheckCopy.button })).toBeEnabled();
  });

  it('ningún texto de la consulta lleva montos ni el signo de pesos', () => {
    const texts = [
      recheckCopy.title,
      recheckCopy.hint,
      recheckCopy.confirmBody,
      recheckCopy.closedTitle,
      recheckCopy.closedHint,
      recheckCopy.closedConfirmBody,
      recheckCopy.unavailable,
      recheckCopy.provider,
      recheckCopy.stillPendingUntil('mañana'),
      ...Object.values(recheckCopy.outcomes),
    ];
    for (const value of texts) expect(value).not.toMatch(/[$\d]/);
  });
});

describe('con el servidor sin el buscador', () => {
  it('avisa, muestra las compras con la lista de antes y deja filtrar por estado', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER()], total: 1 })),
    });
    const found = oldServer();
    const user = userEvent.setup();
    render(<OrdersSection api={api} searchApi={found} />, { wrapper: MemoryRouter });
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Anatomía')).toBeInTheDocument();
    expect(screen.getByText(search.legacy)).toBeInTheDocument();
    expect(api.listOrders).toHaveBeenLastCalledWith({ status: null, page: 0 });
    // Lo que el servidor todavía no sabe hacer no se ofrece
    expect(screen.queryByLabelText(search.emailLabel)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(search.referenceLabel)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.exportCsv.button })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(copy.filterLabel), 'disputed');
    await waitFor(() => {
      expect(api.listOrders).toHaveBeenLastCalledWith({ status: 'disputed', page: 0 });
    });
    // Ya sabe que no está. No vuelve a preguntar en cada búsqueda
    expect(found.search).toHaveBeenCalledTimes(1);
  });

  it('sin compras dice lo de siempre, con o sin estado elegido', async () => {
    const user = userEvent.setup();
    render(<OrdersSection api={fakeApi()} searchApi={oldServer()} />, { wrapper: MemoryRouter });
    // Sin filtro no dice «con ese estado», porque no hay estado elegido
    expect(await screen.findByText(copy.emptyAll)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(copy.filterLabel), 'disputed');
    expect(await screen.findByText(copy.empty)).toBeInTheDocument();
  });

  it('pagina la lista de antes', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER()], total: 60 })),
    });
    const user = userEvent.setup();
    render(<OrdersSection api={api} searchApi={oldServer()} />, { wrapper: MemoryRouter });
    await screen.findByRole('table');
    await user.click(screen.getAllByRole('button', { name: 'Siguiente' }).at(0) as HTMLElement);
    await waitFor(() => {
      expect(api.listOrders).toHaveBeenLastCalledWith({ status: null, page: 1 });
    });
  });

  it('una pendiente de Mercado Pago sin vencimiento sigue como pendiente, no se supone nada', async () => {
    const api = fakeApi({
      listOrders: () =>
        Promise.resolve(
          ok({
            rows: [ORDER({ status: 'pending', method: 'mercadopago', paidAt: null })],
            total: 1,
          }),
        ),
    });
    render(<OrdersSection api={api} searchApi={oldServer()} />, { wrapper: MemoryRouter });
    const table = await screen.findByRole('table');
    expect(within(table).getByText(copy.statuses.pending)).toBeInTheDocument();
    expect(within(table).getByText(/^Por cobrar/)).toBeInTheDocument();
    expect(within(table).queryByText(copy.unfinished)).not.toBeInTheDocument();
  });

  it('el detalle dice que llega después y deja el alumno y su enlace a Personas', async () => {
    const api = fakeApi({
      listOrders: () => Promise.resolve(ok({ rows: [ORDER()], total: 1 })),
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <OrdersSection api={api} searchApi={oldServer()} />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole('button', { name: labels.openFor('Anatomía', 'Ana') }),
    );
    const region = await screen.findByRole('region', { name: labels.regionLabel('Anatomía') });
    expect(await within(region).findByText(labels.unavailable)).toBeInTheDocument();
    expect(within(region).getByText('ana@ejemplo.mx')).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: labels.personFor('Ana') })).toBeInTheDocument();
    expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('si la lista de antes también falla se dice y se puede reintentar', async () => {
    let calls = 0;
    const api = fakeApi({
      listOrders: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok({ rows: [ORDER()], total: 1 }));
      },
    });
    const user = userEvent.setup();
    render(<OrdersSection api={api} searchApi={oldServer()} />, { wrapper: MemoryRouter });
    expect(await screen.findByText(/No hubo conexión con el servidor/)).toBeInTheDocument();
    await user.click(
      screen.getAllByRole('button', { name: 'Intentar de nuevo' }).at(0) as HTMLElement,
    );
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});
