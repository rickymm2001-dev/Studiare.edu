// @vitest-environment jsdom
// Los cobros que entraron, la tarjeta de Admin, Pagos de la edición del ENARM. En pregrado ya no sale en Ventas, y esta
// prueba la sigue cuidando para cuando esa edición regrese. La nube es un objeto falso y el monto lo pone la prueba
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoicesText } from '@/i18n/invoices';
import { RecentPaymentsCard } from './RecentPaymentsCard';

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve(holder.cloud) };
});

beforeEach(() => {
  holder.cloud = null;
});
afterEach(() => {
  cleanup();
});

const text = invoicesText.admin.payments;

describe('RecentPaymentsCard', () => {
  it('lista los últimos cobros, y uno de curso no se marca como devuelto desde aquí', async () => {
    const payment = {
      id: 'p1',
      user_id: 'u1',
      alias: 'Alumna de prueba',
      plan: null,
      purpose: 'course',
      method: 'card',
      provider: 'stripe',
      amount_mxn: 2.5,
      discount_mxn: null,
      promotion_code: null,
      status: 'paid',
      paid_at: '2027-01-12T12:00:00Z',
      created_at: '2027-01-12T12:00:00Z',
      total: 1,
    };
    const rpc = vi.fn((name: string) =>
      Promise.resolve({ data: name === 'admin_recent_payments' ? [payment] : [], error: null }),
    );
    holder.cloud = { rpc };
    render(<RecentPaymentsCard />);
    const card = await screen.findByRole('region', { name: text.title });
    expect(await within(card).findByText(/Alumna de prueba/)).toBeInTheDocument();
    expect(within(card).getByText(text.statuses.paid ?? '')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('admin_recent_payments', { p_limit: 50, p_offset: 0 });
    // Un cobro de curso se devuelve por las devoluciones de Ventas
    expect(within(card).queryByRole('button', { name: text.markRefunded })).not.toBeInTheDocument();
  });
});
