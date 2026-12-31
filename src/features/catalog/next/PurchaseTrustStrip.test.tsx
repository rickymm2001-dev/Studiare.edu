// @vitest-environment jsdom
// La franja del pie de la tienda. Nunca promete acceso inmediato y solo pinta los medios de pago prendidos
import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type * as SessionModule from '@/app/session';
import { makeUser } from '@/data/testing/fixtures';
import { resetReferralSummary } from '@/features/invite/useReferralSummary';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { subjectLook } from './subjectLook';
import { PurchaseTrustStrip } from './PurchaseTrustStrip';

const user = makeUser({ alias: 'Mariana Lopez' });
vi.mock('@/app/session', async (original) => ({
  ...(await original<typeof SessionModule>()),
  useSession: () => ({ status: 'ready', user, settings: {}, isDemo: false }),
}));

afterEach(() => {
  cleanup();
  resetReferralSummary();
  localStorage.clear();
  useCloud.setState({ state: { status: 'off' } });
});
const text = courseCatalogLaneText.trust;
const methods = () => screen.queryByRole('group', { name: text.methods });

describe('Franja de pago seguro', () => {
  it('dice pago seguro y acceso al confirmarse el pago, sin prometer acceso inmediato', () => {
    render(<PurchaseTrustStrip mercadoPago wallets invite={false} />);
    expect(screen.getByText('Pago seguro')).toBeVisible();
    expect(screen.getByText('Acceso en cuanto se confirma tu pago')).toBeVisible();
    expect(document.body.textContent).not.toMatch(/inmediat/i);
  });

  it('con las dos banderas apagadas no nombra ningún medio de pago', () => {
    render(<PurchaseTrustStrip mercadoPago={false} wallets={false} invite={false} />);
    expect(methods()).toBeNull();
  });

  it('cada bandera prende solo sus marcas', () => {
    const only = render(<PurchaseTrustStrip mercadoPago wallets={false} invite={false} />);
    const mercadoPago = methods()?.childElementCount ?? 0;
    expect(mercadoPago).toBe(1);
    only.unmount();
    render(<PurchaseTrustStrip mercadoPago wallets invite={false} />);
    expect(methods()?.childElementCount).toBeGreaterThan(mercadoPago);
  });

  describe('con sesión', () => {
    // Cifras distintas a las de siembra, para que un número escrito a mano se note
    const loadSummary = vi.fn(() =>
      Promise.resolve({
        percent: 13,
        availableAfterDays: 9,
        expiresMonths: 5,
        maxSharePercent: 40,
        availableMxn: 0,
      }),
    );
    const show = (invite: boolean) => {
      loadSummary.mockClear();
      useCloud.setState({
        state: {
          status: 'linked',
          identity: { authId: 'cuenta-1', email: 'a@b.test', role: 'student', alias: null },
        },
      });
      render(
        <MemoryRouter>
          <PurchaseTrustStrip mercadoPago wallets invite={invite} loadSummary={loadSummary} />
        </MemoryRouter>,
      );
    };

    it('con la bandera prendida sale el renglón para invitar, con la cifra de la cuenta', async () => {
      show(true);
      const nudge = await screen.findByRole('region', { name: referralsLaneText.nudge.label });
      // El espacio antes del signo no se corta, así que se compara el texto tal cual
      expect(nudge.textContent).toContain(referralsLaneText.nudge.line(13));
      expect(screen.getByRole('button', { name: referralsLaneText.nudge.copy })).toBeVisible();
    });

    it('con la bandera apagada ni sale ni se piden las cifras', async () => {
      show(false);
      await Promise.resolve();
      expect(screen.queryByRole('button')).toBeNull();
      expect(loadSummary).not.toHaveBeenCalled();
    });
  });

  it('sin sesión no sale el renglón para invitar', () => {
    render(<PurchaseTrustStrip mercadoPago wallets invite />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Aspecto de cada materia', () => {
  it('Anatomía II no toma el icono de Anatomía, y una materia nueva trae uno por omisión', () => {
    expect(subjectLook('anatomia-ii').icon).not.toBe(subjectLook('anatomia').icon);
    expect(subjectLook('materia-nueva').icon).toBeDefined();
  });
});
