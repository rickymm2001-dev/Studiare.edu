// @vitest-environment jsdom
// Planes por suscripción en la tienda y Mi suscripción en Mis cursos (B3), con nube falsa y sin red
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyPlanResult, PlanOffersResult } from '@/data/commerce/coursePlans';
import { t } from '@/i18n/es-MX';
import { plansLaneText } from '@/i18n/lanes/plans';
import { MyCoursesScreen } from './MyCoursesScreen';
import { StoreScreen } from './StoreScreen';
import { CATALOG, myCourses, NOW } from './testFixtures';

afterEach(cleanup);

const PRO = '66666666-6666-4666-8666-666666666666';
const PLUS = '77777777-7777-4777-8777-777777777777';
// Montos de prueba, no de ningún producto real
const offers = (): PlanOffersResult => ({
  ok: true,
  offers: [
    { productId: PLUS, plan: 'plus', prices: { month: 11 } },
    { productId: PRO, plan: 'pro', prices: { month: 22, year: 222 } },
  ],
});
const catalog = () => Promise.resolve({ ok: true as const, catalog: CATALOG });
const noAccess = () => Promise.resolve({ ok: true as const, access: [] });
const on = () => true;
const off = () => false;

const store = (props: Partial<React.ComponentProps<typeof StoreScreen>> = {}) =>
  render(
    <MemoryRouter>
      <StoreScreen loadCatalog={catalog} loadAccess={noAccess} now={() => NOW} {...props} />
    </MemoryRouter>,
  );

describe('Planes en la tienda', () => {
  it('con la bandera apagada no pinta ni pide nada', async () => {
    const loadPlanOffers = vi.fn(() => Promise.resolve(offers()));
    store({ enabled: off, loadPlanOffers });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByText(plansLaneText.store.title)).toBeNull();
    expect(loadPlanOffers).not.toHaveBeenCalled();
  });

  it('con la bandera prendida muestra Pro y Ultra con los precios de la base', async () => {
    store({ enabled: on, loadPlanOffers: () => Promise.resolve(offers()) });
    expect(await screen.findByRole('heading', { name: plansLaneText.store.title })).toBeVisible();
    expect(screen.getByText(plansLaneText.store.perMonth(t.billing.price(11)))).toBeVisible();
    expect(screen.getByText(plansLaneText.store.perYear(t.billing.price(222)))).toBeVisible();
    expect(screen.queryByText(/Max/)).toBeNull();
  });

  it('el botón pide el pago con el producto y el periodo, y abre la dirección que vuelve', async () => {
    const startPlanCheckout = vi.fn(() =>
      Promise.resolve({ ok: true as const, url: 'https://checkout.stripe.com/c/pay/x' }),
    );
    const go = vi.fn();
    store({ enabled: on, loadPlanOffers: () => Promise.resolve(offers()), startPlanCheckout, go });
    const button = await screen.findByRole('button', { name: 'Suscribirme a Ultra, anual' });
    fireEvent.click(button);
    await waitFor(() => {
      expect(go).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/x');
    });
    expect(startPlanCheckout).toHaveBeenCalledWith(PRO, 'year');
  });

  it('muestra por qué no se pudo abrir el pago', async () => {
    store({
      enabled: on,
      loadPlanOffers: () => Promise.resolve(offers()),
      startPlanCheckout: () => Promise.resolve({ ok: false, reason: 'already_subscribed' }),
      go: vi.fn(),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Suscribirme a Pro, mensual' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      plansLaneText.store.failures.already_subscribed,
    );
  });

  it('sin planes con precio no pinta la sección', async () => {
    store({ enabled: on, loadPlanOffers: () => Promise.resolve({ ok: true, offers: [] }) });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    await waitFor(() => {
      expect(screen.queryByText(plansLaneText.store.loading)).toBeNull();
    });
    expect(screen.queryByText(plansLaneText.store.title)).toBeNull();
  });
});

const active = (
  patch: Partial<Extract<MyPlanResult, { ok: true }>['subscription'] & object> = {},
): MyPlanResult => ({
  ok: true,
  subscription: {
    plan: 'pro',
    status: 'active',
    periodEnd: '2027-02-10T12:00:00Z',
    cancelAtPeriodEnd: false,
    accessUntil: '2027-02-10T12:00:00Z',
    endedAt: null,
    ...patch,
  },
});

const mine = (
  props: Partial<React.ComponentProps<typeof MyCoursesScreen>> = {},
  url = '/mis-cursos',
) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <MyCoursesScreen
        loadCourseLessons={() => Promise.resolve({ ok: true as const, courses: myCourses() })}
        loadOrders={() => Promise.resolve({ ok: true as const, orders: [] })}
        now={() => NOW}
        {...props}
      />
    </MemoryRouter>,
  );

describe('Mi suscripción', () => {
  it('con la bandera apagada no pinta ni pide nada', async () => {
    const loadMyPlan = vi.fn(() => Promise.resolve(active()));
    mine({ enabled: off, loadMyPlan });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByText(plansLaneText.mine.title)).toBeNull();
    expect(loadMyPlan).not.toHaveBeenCalled();
  });

  it('muestra el plan, la fecha de renovación y Administrar abre el portal', async () => {
    const openPlanPortal = vi.fn(() =>
      Promise.resolve({ ok: true as const, url: 'https://billing.stripe.com/p/session/x' }),
    );
    const go = vi.fn();
    mine({ enabled: on, loadMyPlan: () => Promise.resolve(active()), openPlanPortal, go });
    expect(await screen.findByText('Plan Ultra')).toBeVisible();
    expect(screen.getByText('Se renueva el 10 de febrero de 2027.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: plansLaneText.mine.manage }));
    await waitFor(() => {
      expect(go).toHaveBeenCalledWith('https://billing.stripe.com/p/session/x');
    });
  });

  it('una cancelada al final del periodo dice hasta cuándo conserva el acceso', async () => {
    mine({ enabled: on, loadMyPlan: () => Promise.resolve(active({ cancelAtPeriodEnd: true })) });
    expect(
      await screen.findByText('Se canceló. Conservas el acceso hasta el 10 de febrero de 2027.'),
    ).toBeVisible();
  });

  it('con un cobro fallido avisa y manda a Administrar, y una terminada ofrece ver planes', async () => {
    const { unmount } = mine({
      enabled: on,
      loadMyPlan: () => Promise.resolve(active({ status: 'past_due' })),
    });
    expect(await screen.findByText(/No pudimos cobrar la renovación/)).toBeVisible();
    unmount();
    mine({
      enabled: on,
      loadMyPlan: () =>
        Promise.resolve(
          active({ status: 'ended', endedAt: '2027-01-05T12:00:00Z', accessUntil: null }),
        ),
    });
    expect(await screen.findByText('Terminó el 5 de enero de 2027.')).toBeVisible();
    expect(screen.getByRole('link', { name: plansLaneText.mine.resubscribe })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(screen.queryByRole('button', { name: plansLaneText.mine.manage })).toBeNull();
  });

  it('la fecha de renovación sale del periodo y con un cobro fallido solo del acceso vigente', async () => {
    const { unmount } = mine({
      enabled: on,
      loadMyPlan: () => Promise.resolve(active({ accessUntil: '2027-02-11T00:30:00Z' })),
    });
    expect(await screen.findByText('Se renueva el 10 de febrero de 2027.')).toBeVisible();
    unmount();
    mine({
      enabled: on,
      loadMyPlan: () => Promise.resolve(active({ status: 'past_due', accessUntil: null })),
    });
    expect(await screen.findByText(/Tu acceso está en pausa hasta que se cobre/)).toBeVisible();
  });

  it('al volver de Stripe sin suscripción todavía avisa que se confirma el pago', async () => {
    mine(
      { enabled: on, loadMyPlan: () => Promise.resolve({ ok: true, subscription: null }) },
      '/mis-cursos?suscripcion=ok',
    );
    expect(await screen.findByText(plansLaneText.mine.pendingNote)).toBeVisible();
  });

  it('muestra el error del portal', async () => {
    mine({
      enabled: on,
      loadMyPlan: () => Promise.resolve(active()),
      openPlanPortal: () => Promise.resolve({ ok: false, reason: 'not_configured' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: plansLaneText.mine.manage }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      plansLaneText.mine.portalFailures.not_configured,
    );
  });
});
