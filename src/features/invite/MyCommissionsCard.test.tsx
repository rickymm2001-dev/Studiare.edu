// @vitest-environment jsdom
// Mis comisiones (E2). Solo se ve si la cuenta es promotor, muestra el resumen y los movimientos, y no trae nada de
// quien compró. Con la lectura inyectada, sin la nube
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type { MyCommissionRow, MyCommissions } from '@/data/attribution/myCommissions';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { InviteScreen } from './InviteScreen';
import { MyCommissionsCard } from './MyCommissionsCard';

vi.mock('@/data/cloud/client', () => ({
  cloudConfigured: () => true,
  getCloud: () => null,
  loadCloud: () => Promise.resolve(null),
}));

const text = referralsLaneText.commissions;
const AT = '2027-03-02T12:00:00.000Z';

afterEach(() => {
  cleanup();
  useCloud.setState({ state: { status: 'signed-out' } as never });
});

const row = (patch: Partial<MyCommissionRow> = {}): MyCommissionRow => ({
  kind: 'accrual',
  amountMxn: 40,
  level: 'direct',
  pct: 20,
  reason: null,
  status: 'available',
  createdAt: AT,
  availableAt: AT,
  ...patch,
});

const promoter = (
  patch: Partial<Extract<MyCommissions, { promoter: true }>> = {},
): MyCommissions => ({
  promoter: true,
  active: true,
  availableMxn: 40,
  pendingMxn: 20,
  paidMxn: 10,
  balanceMxn: 30,
  total: 3,
  rows: [
    row({
      kind: 'payout',
      amountMxn: -10,
      level: null,
      pct: null,
      status: 'paid',
      availableAt: null,
    }),
    row({
      kind: 'reversal',
      amountMxn: -40,
      reason: 'chargeback',
      status: 'reversed',
      availableAt: null,
    }),
    row({ level: 'second', pct: 10, amountMxn: 20, status: 'pending' }),
  ],
  ...patch,
});

describe('MyCommissionsCard', () => {
  it('quien no es promotor no ve nada', async () => {
    const load = vi.fn(() => Promise.resolve({ promoter: false } as MyCommissions));
    const { container } = render(<MyCommissionsCard load={load} />);
    await waitFor(() => {
      expect(load).toHaveBeenCalledWith(0);
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('si la lectura falla no muestra nada', async () => {
    const load = vi.fn(() => Promise.resolve(null));
    const { container } = render(<MyCommissionsCard load={load} />);
    await waitFor(() => {
      expect(load).toHaveBeenCalled();
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('el promotor ve su saldo y sus movimientos con estado', async () => {
    render(<MyCommissionsCard load={() => Promise.resolve(promoter())} />);
    expect(await screen.findByRole('heading', { name: text.title })).toBeInTheDocument();
    expect(screen.getByText(text.concept.second('10 %'))).toBeInTheDocument();
    expect(screen.getByText(text.concept.chargeback)).toBeInTheDocument();
    expect(screen.getByText(text.concept.payout)).toBeInTheDocument();
    expect(screen.getByText(text.status.pending, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(text.status.reversed)).toBeInTheDocument();
    expect(screen.getByText(text.status.paid, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(text.balance)).toBeInTheDocument();
    expect(screen.queryByText(text.inactive)).not.toBeInTheDocument();
    // Ninguna palabra de quien compró
    expect(document.body.textContent).not.toMatch(/correo|compr[oó] |alumno|orden/i);
  });

  it('un promotor dado de baja lo ve avisado y sigue viendo lo ganado', async () => {
    render(<MyCommissionsCard load={() => Promise.resolve(promoter({ active: false }))} />);
    expect(await screen.findByText(text.inactive)).toBeInTheDocument();
  });

  it('ver más suma la siguiente página y se quita al llegar al total', async () => {
    const load = vi.fn((page: number) =>
      Promise.resolve(
        page === 0
          ? promoter({
              total: 4,
              rows: [row({ amountMxn: 11 }), row({ amountMxn: 12 }), row({ amountMxn: 13 })],
            })
          : promoter({ total: 4, rows: [row({ amountMxn: 14 })] }),
      ),
    );
    const user = userEvent.setup();
    render(<MyCommissionsCard load={load} />);
    await user.click(await screen.findByRole('button', { name: text.more }));
    await waitFor(() => {
      expect(load).toHaveBeenCalledWith(1);
    });
    expect(await screen.findByText(/\$14\.00/)).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: text.more })).not.toBeInTheDocument();
  });

  it('una falla al pedir más lo dice y deja reintentar', async () => {
    const load = vi.fn((page: number) =>
      Promise.resolve(page === 0 ? promoter({ total: 9 }) : null),
    );
    const user = userEvent.setup();
    render(<MyCommissionsCard load={load} />);
    await user.click(await screen.findByRole('button', { name: text.more }));
    expect(await screen.findByText(text.moreFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: text.more })).toBeEnabled();
  });
});

describe('Invitar con comisiones', () => {
  it('el promotor ve sus comisiones debajo de su enlace y el alumno no', async () => {
    useCloud.setState({ state: { status: 'linked', identity: { authId: 'a' } } as never });
    const load = () =>
      Promise.resolve({ token: '0123456789abcdef0123456789abcdef', registered: 1 });
    const { unmount } = render(
      <MemoryRouter>
        <InviteScreen load={load} loadCommissions={() => Promise.resolve(promoter())} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: text.title })).toBeInTheDocument();
    unmount();
    render(
      <MemoryRouter>
        <InviteScreen load={load} loadCommissions={() => Promise.resolve({ promoter: false })} />
      </MemoryRouter>,
    );
    await screen.findByTestId('invite-link');
    expect(screen.queryByRole('heading', { name: text.title })).not.toBeInTheDocument();
  });
});
