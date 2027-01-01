// @vitest-environment jsdom
// Mis créditos (E3). El saldo, las reglas que manda el servidor y los movimientos. Con la lectura inyectada, sin la nube
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MY_CREDITS_PAGE, type MyCreditRow, type MyCredits } from '@/data/attribution/myCredits';
import { formatCredits, referralsLaneText } from '@/i18n/lanes/referrals';
import { MyCreditsCard } from './MyCreditsCard';

vi.mock('@/data/cloud/client', () => ({
  cloudConfigured: () => true,
  getCloud: () => null,
  loadCloud: () => Promise.resolve(null),
}));

const text = referralsLaneText.credits;
afterEach(cleanup);

const row = (patch: Partial<MyCreditRow> = {}): MyCreditRow => ({
  kind: 'earn',
  amountMxn: 100,
  status: 'available',
  createdOn: '2027-01-13',
  availableOn: '2027-01-20',
  expiresOn: '2028-01-20',
  ...patch,
});

const credits = (patch: Partial<Extract<MyCredits, { enabled: true }>> = {}): MyCredits => ({
  enabled: true,
  rules: {
    percent: 12,
    availableAfterDays: 9,
    expiresMonths: 6,
    maxSharePercent: 40,
    withCoupon: true,
  },
  availableMxn: 80,
  pendingMxn: 33.33,
  nextExpiry: { on: '2028-01-20', amountMxn: 80 },
  total: 3,
  rows: [
    row(),
    row({ kind: 'use', amountMxn: -20, status: 'used', availableOn: null, expiresOn: null }),
    row({ amountMxn: 33.33, status: 'pending', availableOn: '2027-02-03' }),
  ],
  ...patch,
});

describe('MyCreditsCard', () => {
  it('muestra el saldo, lo que llega, lo que vence y cada movimiento, con las reglas del servidor', async () => {
    const load = vi.fn(() => Promise.resolve(credits()));
    render(<MyCreditsCard load={load} />);
    expect(await screen.findByTestId('credits-available')).toHaveTextContent(
      text.available('80 créditos'),
    );
    expect(load).toHaveBeenCalledWith(MY_CREDITS_PAGE);
    expect(screen.getByText(text.worth)).toBeVisible();
    expect(screen.getByText(text.rules(40, 6, true).replaceAll('\u00a0', ' '))).toBeVisible();
    expect(document.body).toHaveTextContent(text.pending('33.33 créditos'));
    expect(screen.getByText(text.nextExpiry('80 créditos', '20 de enero de 2028'))).toBeVisible();
    // Los movimientos van en su cajón
    expect(screen.queryByText('+100')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: text.historyTitle }));
    expect(await screen.findByRole('dialog', { name: text.historyTitle })).toBeVisible();
    expect(screen.getAllByText('−20').length).toBeGreaterThan(0);
    expect(screen.getAllByText('+100').length).toBeGreaterThan(0);
    expect(screen.getAllByText(text.status.used).length).toBeGreaterThan(0);
    expect(screen.getAllByText(text.availableOn('3 de febrero de 2027')).length).toBeGreaterThan(0);
  });

  it('con la base de antes no promete juntarlos con un cupón', async () => {
    const rules = {
      percent: 10,
      availableAfterDays: 7,
      expiresMonths: 12,
      maxSharePercent: 50,
      withCoupon: false,
    };
    render(<MyCreditsCard load={() => Promise.resolve(credits({ rules }))} />);
    expect(await screen.findByText(/hasta el 50 % de un curso/)).toBeVisible();
    expect(screen.queryByText(/cupón/)).toBeNull();
  });

  it('con el tope en 100 dice que pueden cubrir toda la compra', async () => {
    const rules = {
      percent: 10,
      availableAfterDays: 7,
      expiresMonths: 12,
      maxSharePercent: 100,
      withCoupon: true,
    };
    render(<MyCreditsCard load={() => Promise.resolve(credits({ rules }))} />);
    expect(await screen.findByText(/pueden cubrir toda tu compra/)).toBeVisible();
    expect(screen.queryByText(/100 %/)).toBeNull();
  });

  it('sin movimientos invita a compartir el enlace', async () => {
    render(
      <MyCreditsCard
        load={() =>
          Promise.resolve(
            credits({ availableMxn: 0, pendingMxn: 0, nextExpiry: null, total: 0, rows: [] }),
          )
        }
      />,
    );
    expect(await screen.findByText(text.empty)).toBeVisible();
    expect(screen.getByTestId('credits-available')).toHaveTextContent(text.available('0 créditos'));
    expect(screen.queryByRole('button', { name: text.historyTitle })).toBeNull();
  });

  it('con los créditos apagados no muestra nada', async () => {
    const load = vi.fn(() => Promise.resolve({ enabled: false } as MyCredits));
    const { container } = render(<MyCreditsCard load={load} />);
    await waitFor(() => {
      expect(load).toHaveBeenCalled();
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('si no carga lo dice y deja reintentar', async () => {
    const load = vi
      .fn<() => Promise<MyCredits | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValue(credits());
    render(<MyCreditsCard load={load} />);
    expect(await screen.findByText(text.loadFailedTitle)).toBeVisible();
    await userEvent.click(screen.getByRole('button'));
    expect(await screen.findByTestId('credits-available')).toBeVisible();
  });

  it('Ver más pide una página más, siempre desde el primero', async () => {
    const load = vi.fn(() => Promise.resolve(credits({ total: 9 })));
    render(<MyCreditsCard load={load} />);
    await userEvent.click(await screen.findByRole('button', { name: text.historyTitle }));
    await userEvent.click(await screen.findByRole('button', { name: text.more }));
    expect(load).toHaveBeenLastCalledWith(3 + MY_CREDITS_PAGE);
  });

  it('con lo que la pantalla ya leyó no vuelve a pedirlo', () => {
    const load = vi.fn(() => Promise.resolve(credits()));
    render(<MyCreditsCard load={load} first={credits()} />);
    expect(screen.getByTestId('credits-available')).toBeVisible();
    expect(load).not.toHaveBeenCalled();
  });

  it('uno solo va en singular y los centavos se ven', () => {
    expect(formatCredits(1)).toBe('1 crédito');
    expect(formatCredits(1234.5)).toBe('1,234.5 créditos');
  });
});
