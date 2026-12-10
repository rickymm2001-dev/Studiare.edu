// @vitest-environment jsdom
// Mis comisiones (E2). Solo se ve si la cuenta es promotor, muestra el resumen y los movimientos, y no trae nada de
// quien compró. Con la lectura inyectada, sin la nube
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import {
  MY_COMMISSIONS_PAGE,
  type MyCommissionRow,
  type MyCommissions,
} from '@/data/attribution/myCommissions';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { InviteScreen } from './InviteScreen';
import { MyCommissionsCard } from './MyCommissionsCard';

vi.mock('@/data/cloud/client', () => ({
  cloudConfigured: () => true,
  getCloud: () => null,
  loadCloud: () => Promise.resolve(null),
}));

const text = referralsLaneText.commissions;
const AT = '2027-03-02';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useCloud.setState({ state: { status: 'signed-out' } as never });
});

const row = (patch: Partial<MyCommissionRow> = {}): MyCommissionRow => ({
  kind: 'accrual',
  amountMxn: 40,
  level: 'direct',
  pct: 20,
  status: 'available',
  createdOn: AT,
  availableOn: AT,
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
      availableOn: null,
    }),
    row({
      kind: 'reversal',
      amountMxn: -40,
      status: 'reversed',
      availableOn: null,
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
      expect(load).toHaveBeenCalledWith(MY_COMMISSIONS_PAGE);
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('si la lectura falla lo dice y deja reintentar, distinto de no ser promotor', async () => {
    const load = vi
      .fn<(count: number) => Promise<MyCommissions | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValue(promoter());
    const user = userEvent.setup();
    render(<MyCommissionsCard load={load} />);
    expect(await screen.findByText(text.loadFailedTitle)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(await screen.findByRole('heading', { name: text.title })).toBeInTheDocument();
  });

  it('el saldo es la cifra principal y lo demás va chico debajo', async () => {
    render(<MyCommissionsCard load={() => Promise.resolve(promoter())} />);
    expect(await screen.findByText(text.toCollect('$30.00'))).toBeInTheDocument();
  });

  it('en el teléfono los movimientos son tarjetas con etiqueta y valor', async () => {
    render(<MyCommissionsCard load={() => Promise.resolve(promoter())} />);
    expect(await screen.findByRole('list', { name: text.historyTitle })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('el promotor ve su saldo y sus movimientos con estado', async () => {
    render(<MyCommissionsCard load={() => Promise.resolve(promoter())} />);
    expect(await screen.findByRole('heading', { name: text.title })).toBeInTheDocument();
    expect(screen.getByText(text.concept.second('10 %'))).toBeInTheDocument();
    expect(screen.getByText(text.concept.reversal)).toBeInTheDocument();
    expect(screen.getByText(text.concept.payout)).toBeInTheDocument();
    expect(screen.getByText(text.status.pending, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(text.status.reversed)).toBeInTheDocument();
    expect(screen.getByText(text.status.paid, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(text.toCollect('$30.00'))).toBeInTheDocument();
    expect(screen.queryByText(text.inactive)).not.toBeInTheDocument();
    // Ninguna palabra de quien compró
    expect(document.body.textContent).not.toMatch(/correo|compr[oó] |alumno|orden/i);
  });

  it('un promotor dado de baja lo ve avisado y sigue viendo lo ganado', async () => {
    render(<MyCommissionsCard load={() => Promise.resolve(promoter({ active: false }))} />);
    expect(await screen.findByText(text.inactive)).toBeInTheDocument();
  });

  it('ver más pide otra vez desde el primero con una página más, sin repetir renglones, y se quita al llegar al total', async () => {
    const first = [row({ amountMxn: 11 }), row({ amountMxn: 12 }), row({ amountMxn: 13 })];
    // Entró un movimiento nuevo entre las dos lecturas. Como se pide todo desde el inicio, no se repite ninguno
    const load = vi.fn((count: number) =>
      Promise.resolve(
        count === MY_COMMISSIONS_PAGE
          ? promoter({ total: 4, rows: first })
          : promoter({ total: 4, rows: [row({ amountMxn: 14 }), ...first] }),
      ),
    );
    stubViewport('wide');
    const user = userEvent.setup();
    render(<MyCommissionsCard load={load} />);
    await user.click(await screen.findByRole('button', { name: text.more }));
    await waitFor(() => {
      expect(load).toHaveBeenCalledWith(3 + MY_COMMISSIONS_PAGE);
    });
    expect(await screen.findByText(/\$14\.00/)).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(5);
    vi.unstubAllGlobals();
    expect(screen.queryByRole('button', { name: text.more })).not.toBeInTheDocument();
  });

  it('una falla al pedir más lo dice y deja reintentar', async () => {
    const load = vi.fn((count: number) =>
      Promise.resolve(count === MY_COMMISSIONS_PAGE ? promoter({ total: 9 }) : null),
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
