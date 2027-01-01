// @vitest-environment jsdom
// El aviso para invitar. Dice cuánto se gana con las cifras de la cuenta, pide el enlace solo al tocar y respeta el «Ahora no»
import 'fake-indexeddb/auto';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type * as SessionModule from '@/app/session';
import { makeUser } from '@/data/testing/fixtures';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { InviteNudge } from './InviteNudge';
import { canShowNudge, DISMISS_MS, dismissNudge, LINE_EVERY_MS, markLineShown } from './nudgeStore';
import { NUDGE_STORAGE_KEY } from './nudgeKey';
import { resetReferralSummary, type ReferralSummary } from './useReferralSummary';

const text = referralsLaneText.nudge;
const user = makeUser({ alias: 'Mariana Lopez' });
vi.mock('@/app/session', async (original) => ({
  ...(await original<typeof SessionModule>()),
  useSession: () => ({ status: 'ready', user, settings: {}, isDemo: false }),
}));

// Cifras distintas a las de siembra, para que un número escrito a mano se note
const SUMMARY: ReferralSummary = {
  percent: 13,
  availableAfterDays: 9,
  expiresMonths: 5,
  maxSharePercent: 40,
  availableMxn: 0,
};
const URL_OF_MINE = 'https://studiare.test/i/abc';

beforeEach(() => {
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId: 'cuenta-1', email: 'a@b.test', role: 'student', alias: null },
    },
  });
});
afterEach(() => {
  cleanup();
  resetReferralSummary();
  localStorage.clear();
  useCloud.setState({ state: { status: 'off' } });
});

function show(
  props: { variant?: 'card' | 'line'; summary?: ReferralSummary | null } = {},
  copy = vi.fn(() => Promise.resolve()),
) {
  const load = vi.fn(() => Promise.resolve<string | null>(URL_OF_MINE));
  const { variant = 'card', summary = SUMMARY } = props;
  render(
    <MemoryRouter>
      <InviteNudge
        variant={variant}
        loadSummary={() => Promise.resolve(summary)}
        share={{ load, browser: { copy } }}
      />
    </MemoryRouter>,
  );
  return { load, copy };
}

describe('InviteNudge', () => {
  it('dice qué se gana y las reglas con las cifras de la cuenta, en pastel', async () => {
    show();
    const title = await screen.findByRole('heading', { name: text.title });
    expect(title).toHaveTextContent('créditos para más cursos');
    expect(screen.getByText(/recibes en créditos el 13 % de lo que pague/)).toBeVisible();
    expect(screen.getByText(/9 días después de la compra, duran 5 meses/)).toHaveTextContent(
      'hasta el 40 % de tu compra',
    );
    expect(screen.getByRole('region', { name: text.title })).toHaveClass('bg-primary-soft');
    expect(screen.getByRole('link', { name: text.how })).toHaveAttribute('href', '/invitar');
    expect(screen.queryByRole('link', { name: text.store })).toBeNull();
  });

  it('pide el enlace al tocar y no al pintar, y dice que lo copió', async () => {
    const person = userEvent.setup();
    const { load, copy } = show();
    const button = await screen.findByRole('button', { name: text.copy });
    expect(load).not.toHaveBeenCalled();
    await person.click(button);
    expect(copy).toHaveBeenCalledWith(URL_OF_MINE);
    expect(await screen.findByText(referralsLaneText.invite.copied)).toBeVisible();
  });

  it('si el navegador no deja copiar, muestra el enlace para copiarlo a mano, y sin enlace lo dice', async () => {
    const person = userEvent.setup();
    const { load } = show(
      {},
      vi.fn(() => Promise.reject(new Error('sin permiso'))),
    );
    await person.click(await screen.findByRole('button', { name: text.copy }));
    expect(await screen.findByText(URL_OF_MINE)).toBeVisible();
    load.mockResolvedValueOnce(null);
    await person.click(screen.getByRole('button', { name: text.copy }));
    expect(await screen.findByText(text.failed)).toBeVisible();
  });

  it('con saldo lo dice y lleva a la tienda', async () => {
    show({ summary: { ...SUMMARY, availableMxn: 250 } });
    expect(
      await screen.findByRole('heading', { name: text.balance('250 créditos') }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: text.store })).toHaveAttribute(
      'href',
      shellNavText.paths.catalog,
    );
  });

  it('Ahora no lo quita, y no vuelve a salir', async () => {
    const person = userEvent.setup();
    show();
    await person.click(await screen.findByRole('button', { name: text.dismiss }));
    expect(screen.queryByRole('region')).toBeNull();
    cleanup();
    show({ variant: 'line' });
    await waitFor(() => {
      expect(localStorage.getItem(NUDGE_STORAGE_KEY)).toContain(user.id);
    });
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('el renglón se queda a la vista y deja anotado que ya salió', async () => {
    show({ variant: 'line' });
    expect(
      await screen.findByText(/^Invita y gana créditos.*Recibes el 13 % de lo que pague/),
    ).toBeVisible();
    expect(canShowNudge(user.id, 'line', Date.now())).toBe(false);
    expect(canShowNudge(user.id, 'card', Date.now())).toBe(true);
  });

  it('sin resumen no pinta nada', async () => {
    show({ summary: null });
    await Promise.resolve();
    expect(screen.queryByRole('region')).toBeNull();
  });
});

describe('nudgeStore', () => {
  it('Ahora no dura 30 días y el renglón descansa una semana, por cuenta', () => {
    dismissNudge('a', 1000);
    expect(canShowNudge('a', 'card', 999 + DISMISS_MS)).toBe(false);
    expect(canShowNudge('a', 'card', 1000 + DISMISS_MS)).toBe(true);
    expect(canShowNudge('b', 'card', 1000)).toBe(true);
    markLineShown('b', 1000);
    expect(canShowNudge('b', 'line', 999 + LINE_EVERY_MS)).toBe(false);
    expect(canShowNudge('b', 'line', 1000 + LINE_EVERY_MS)).toBe(true);
  });

  it('lo guardado que no se entiende no estorba', () => {
    localStorage.setItem(NUDGE_STORAGE_KEY, '{"a":3');
    expect(canShowNudge('a', 'card', 1)).toBe(true);
  });
});
