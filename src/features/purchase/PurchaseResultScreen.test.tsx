// @vitest-environment jsdom
// La pantalla de resultado de la compra de un solo curso. Cuándo sale el renglón para invitar, cuándo salen los tres pasos
// de un pago en espera y qué monto se dice. El monto es siempre el que cobró el servidor, y la demostración no dice ninguno.
// A dónde llevan sus botones está en PurchaseResultLinks.test.tsx
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type { OrderStatus } from '@/data/commerce/courseCheckout';
import { t } from '@/i18n/es-MX';
import { PurchaseResultView } from './PurchaseResultScreen';

// Qué dice la invitación se prueba en InviteNudge.test.tsx. Aquí solo importa si la pantalla la pone
vi.mock('@/features/invite/InviteNudge', () => ({
  InviteNudge: () => <p>Renglón para invitar</p>,
}));

const text = t.lanes.commerce.result;
const INVITE = 'Renglón para invitar';
const ORDER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
/** Un monto de prueba que no se parece a ningún precio */
const CHARGED = 37;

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
  useCloud.setState({ state: { status: 'off' } });
});

async function show(
  patch: Partial<OrderStatus> = {},
  props: Partial<React.ComponentProps<typeof PurchaseResultView>> = {},
) {
  const order: OrderStatus = {
    id: ORDER,
    status: 'paid',
    method: 'card',
    title: 'Curso de prueba',
    chargedMxn: CHARGED,
    paidAt: null,
    expiresAt: null,
    hasAccess: true,
    ...patch,
  };
  render(
    <MemoryRouter>
      <PurchaseResultView
        orderId={ORDER}
        load={() => Promise.resolve({ ok: true, order })}
        loadInstructions={() => Promise.resolve({ ok: true, instructions: [] })}
        intervalMs={100_000}
        {...props}
      />
    </MemoryRouter>,
  );
  await screen.findByRole('region', { name: text.itemLabel });
  // Da tiempo a que llegue la invitación, que se baja aparte. Así su ausencia sí dice algo
  await act(async () => {
    await vi.dynamicImportSettled();
  });
}

const pending = { status: 'pending', hasAccess: false } as const;

describe('el renglón para invitar', () => {
  it('sale con el pago hecho', async () => {
    await show();
    expect(await screen.findByText(INVITE)).toBeVisible();
  });

  it.each([
    ['en espera de una ficha', { ...pending, method: 'oxxo' }],
    ['con la tarjeta confirmándose', { ...pending, method: 'card' }],
    ['vencida', { status: 'expired', hasAccess: false }],
    ['fallida', { status: 'failed', hasAccess: false }],
    ['devuelta', { status: 'refunded', hasAccess: false }],
  ] as const)('no sale con la compra %s', async (_name, patch) => {
    await show(patch);
    expect(screen.queryByText(INVITE)).toBeNull();
  });

  it('no sale en la demostración, aunque diga pagada', async () => {
    await show({}, { demo: true });
    expect(screen.getByText(text.paidTitle)).toBeVisible();
    expect(screen.queryByText(INVITE)).toBeNull();
  });
});

describe('los tres pasos de un pago en espera', () => {
  it.each([
    ['oxxo', text.steps.slip],
    ['spei', text.steps.transfer],
  ] as const)('con %s salen, y el que toca es el del alumno', async (method, first) => {
    await show({ ...pending, method });
    const steps = within(screen.getByRole('list', { name: text.steps.label })).getAllByRole(
      'listitem',
    );
    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveTextContent(first);
    expect(steps.map((step) => step.getAttribute('aria-current'))).toEqual(['step', null, null]);
  });

  it('no salen con la tarjeta confirmándose, si el alumno canceló ni con el pago hecho', async () => {
    await show({ ...pending, method: 'card' });
    expect(screen.queryByRole('list', { name: text.steps.label })).toBeNull();
    cleanup();
    await show({ ...pending, method: 'oxxo' }, { canceled: true });
    expect(screen.queryByRole('list', { name: text.steps.label })).toBeNull();
    cleanup();
    await show({ method: 'oxxo' });
    expect(screen.queryByRole('list', { name: text.steps.label })).toBeNull();
  });
});

it('la ficha por pagar va antes de lo comprado', async () => {
  await show(
    { ...pending, method: 'oxxo' },
    {
      loadInstructions: () =>
        Promise.resolve({
          ok: true,
          instructions: [
            {
              orderId: ORDER,
              kind: 'oxxo',
              url: 'https://payments.stripe.com/oxxo/voucher/prueba',
              expiresAt: null,
            },
          ],
        }),
    },
  );
  const slip = await screen.findByRole('link', { name: new RegExp(text.openSlip.oxxo) });
  const bought = screen.getByRole('region', { name: text.itemLabel });
  expect(slip.compareDocumentPosition(bought) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

describe('el monto de la compra', () => {
  const bought = () => screen.getByRole('region', { name: text.itemLabel });

  it('es el que cobró el servidor', async () => {
    await show();
    expect(within(bought()).getByText(t.billing.price(CHARGED))).toBeVisible();
  });

  it('en la demostración no sale ninguno, y lleva su etiqueta', async () => {
    await show({}, { demo: true });
    expect(screen.getByText(text.demoLabel)).toBeVisible();
    expect(bought()).toHaveTextContent('Curso de prueba');
    expect(document.body).not.toHaveTextContent(/\d|MXN/);
  });
});
