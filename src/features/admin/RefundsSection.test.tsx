// @vitest-environment jsdom
// Devoluciones, en Ventas. La lista de todas con sus filtros, reabrir una rechazada y devolver una compra como excepción.
// Lo que espera una decisión está en sales/PendingBoard.test.tsx
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/es-MX';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { RefundsSection } from './RefundsSection';
import { U, api, request } from './sales/refundFakes';
import type { CourseRefundsApi } from './sales/refundsApi';
import { useRefundQueue } from './sales/useRefundQueue';

function Section({ fake, onSolve }: { fake: CourseRefundsApi; onSolve: () => void }) {
  return <RefundsSection queue={useRefundQueue(fake)} onSolve={onSolve} />;
}
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const show = (fake: CourseRefundsApi, onSolve: () => void = () => undefined) =>
  render(
    <MemoryRouter>
      <Section fake={fake} onSolve={onSolve} />
    </MemoryRouter>,
  );
const text = commerceLaneText.refunds.admin;
const copy = panelsLaneText.courseAdmin.salesDesk.refunds;
const statuses = panelsLaneText.courseAdmin.orders.detail.refundStatuses;
const ANA = text.student('Ana');

describe('Devoluciones', () => {
  it('al llegar al tope del servidor dice que son las más recientes', async () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) =>
        request({ requestId: String(index), status: 'refunded' }),
      );
    show(api(many(199)));
    await screen.findByRole('table');
    expect(screen.queryByText(copy.capped(200))).not.toBeInTheDocument();
    cleanup();
    show(api(many(200)));
    expect(await screen.findByText(copy.capped(200))).toBeInTheDocument();
  });

  it('trae todas con su estado, y los filtros dicen cuántas hay de cada una', async () => {
    show(
      api([
        request({ title: 'Nueva' }),
        request({ requestId: 'a', title: 'En camino', status: 'approved' }),
        request({ requestId: 'b', title: 'Regresada', status: 'refunded' }),
        request({ requestId: 'c', title: 'Negada', status: 'rejected' }),
      ]),
    );
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(within(table).getByText(statuses.refunded ?? '')).toBeInTheDocument();
    for (const [filter, title] of [
      [copy.filters.pending, 'Nueva'],
      [copy.filters.owed, 'En camino'],
      [copy.filters.done, 'Regresada'],
      [copy.filters.rejected, 'Negada'],
    ] as const) {
      const chip = screen.getByRole('button', { name: new RegExp(`^${filter}`) });
      expect(chip).toHaveTextContent('1');
      fireEvent.click(chip);
      expect(chip).toHaveAttribute('aria-pressed', 'true');
      expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
      expect(within(screen.getByRole('table')).getByText(title)).toBeInTheDocument();
    }
  });

  it('lo que espera algo lleva a Por resolver, y aquí no se decide', async () => {
    const onSolve = vi.fn();
    show(api([request()]), onSolve);
    fireEvent.click(await screen.findByRole('button', { name: copy.solveFor('Mediastino', ANA) }));
    expect(onSolve).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^Aprobar/ })).not.toBeInTheDocument();
  });

  it('el admin reabre una rechazada con una nota', async () => {
    const fake = api([request({ status: 'rejected', resolutionNote: 'No procede' })]);
    show(fake);
    // Se reabre desde su renglón, porque ya no pide una decisión
    fireEvent.click(
      await screen.findByRole('button', {
        name: copy.reopenRowFor('Mediastino', text.student('Ana')),
      }),
    );
    const reopen = screen.getByRole('button', { name: text.reopen });
    expect(reopen).toBeVisible();
    expect(reopen).toBeDisabled();
    expect(screen.getByText(text.rejectedNote('No procede'))).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(text.reopenNoteLabel), {
      target: { value: 'Mandó más datos' },
    });
    fireEvent.click(reopen);
    await waitFor(() => {
      expect(fake.reopen).toHaveBeenCalledWith(U, 'Mandó más datos');
    });
    expect(await screen.findByText(text.reopenDone)).toBeInTheDocument();
  });

  it('una devuelta enseña su detalle sin nada que reabrir, y sin solicitudes lo dice', async () => {
    const first = show(
      api([request({ status: 'refunded', orderStatus: 'refunded', stripeRefundId: 're_9' })]),
    );
    const open = await screen.findByRole('button', { name: copy.detailFor('Mediastino', ANA) });
    fireEvent.click(open);
    expect(screen.getByText(copy.refundId('re_9'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.reopen })).not.toBeInTheDocument();
    first.unmount();
    show(api([]));
    expect(await screen.findByText(copy.empty)).toBeInTheDocument();
  });

  it('una rechazada de una compra que ya no está pagada no ofrece reabrir', async () => {
    show(api([request({ status: 'rejected', orderStatus: 'refunded' })]));
    expect(
      await screen.findByRole('button', { name: copy.detailFor('Mediastino', ANA) }),
    ).toBeInTheDocument();
  });

  it('abre una excepción con motivo escrito', async () => {
    const fake = api([], [], {
      find: () =>
        Promise.resolve({
          ok: true as const,
          value: [
            {
              orderId: U,
              title: 'Mediastino',
              chargedMxn: 120,
              paidAt: '2027-01-01T12:00:00Z',
              orderStatus: 'paid',
              hasRequest: false,
            },
          ],
        }),
    });
    show(fake);
    fireEvent.click(await screen.findByRole('button', { name: text.exceptionTitle }));
    fireEvent.change(screen.getByLabelText(text.exceptionEmail), {
      target: { value: 'ana@x.mx' },
    });
    fireEvent.click(screen.getByRole('button', { name: text.exceptionSearch }));
    const open = await screen.findByRole('button', { name: text.exceptionOpen });
    expect(open).toBeDisabled();
    fireEvent.change(screen.getByLabelText(text.exceptionNote), {
      target: { value: 'Cobro doble' },
    });
    fireEvent.click(open);
    await waitFor(() => {
      expect(fake.openException).toHaveBeenCalledWith(U, 'Cobro doble');
    });
    expect(await screen.findByText(text.exceptionDone)).toBeInTheDocument();
  });

  it('una compra que no está pagada no ofrece abrir la excepción, dice cómo está', async () => {
    const order = {
      orderId: U,
      title: 'Mediastino',
      chargedMxn: 120,
      paidAt: '2027-01-01T12:00:00Z',
      orderStatus: 'refunded',
      hasRequest: false,
    };
    show(api([], [], { find: () => Promise.resolve({ ok: true as const, value: [order] }) }));
    fireEvent.click(await screen.findByRole('button', { name: text.exceptionTitle }));
    fireEvent.change(screen.getByLabelText(text.exceptionEmail), { target: { value: 'ana@x.mx' } });
    fireEvent.click(screen.getByRole('button', { name: text.exceptionSearch }));
    expect(
      await screen.findByText(panelsLaneText.courseAdmin.orders.statuses.refunded),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.exceptionOpen })).not.toBeInTheDocument();
  });

  it('un permiso negado se dice, y una falla deja reintentar', async () => {
    const first = show(
      api([], [], { loadQueue: () => Promise.resolve({ ok: false, reason: 'forbidden' }) }),
    );
    expect(await screen.findByText(text.forbidden)).toBeInTheDocument();
    first.unmount();
    let calls = 0;
    show(
      api([], [], {
        loadQueue: () => {
          calls += 1;
          return Promise.resolve(
            calls === 1 ? { ok: false, reason: 'failed' } : { ok: true, value: [request()] },
          );
        },
      }),
    );
    expect(await screen.findByText(text.errorBody)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.states.error.retry }));
    expect(await screen.findByText('Mediastino')).toBeInTheDocument();
  });
});
