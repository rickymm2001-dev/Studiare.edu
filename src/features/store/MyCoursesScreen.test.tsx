// @vitest-environment jsdom
// Mis cursos. Avance, vencimiento con aviso a 30 días, pagos en espera, vacío y fallos
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyOrder } from '@/data/catalog/myCourses';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { MyCoursesScreen, type MyCoursesScreenProps } from './MyCoursesScreen';
import { IDS, myCourses, NOW } from './testFixtures';

afterEach(cleanup);

const text = contentLaneText.myCourses;
const courses = (endsAt?: string) => () =>
  Promise.resolve({ ok: true as const, courses: myCourses(endsAt) });
const orders = (list: MyOrder[]) => () => Promise.resolve({ ok: true as const, orders: list });
const order = (patch: Partial<MyOrder> = {}): MyOrder => ({
  id: IDS.order,
  productId: IDS.blockProduct,
  kind: 'block',
  title: 'Bloque uno',
  listPriceMxn: 1,
  creditsAppliedMxn: 0,
  chargedMxn: 1,
  method: 'oxxo',
  status: 'pending',
  createdAt: '2027-01-14T12:00:00Z',
  paidAt: null,
  expiresAt: '2027-01-20T12:00:00Z',
  ...patch,
});

const renderMine = (props: MyCoursesScreenProps = {}) =>
  render(
    <MemoryRouter>
      <MyCoursesScreen
        loadCourseLessons={courses()}
        loadOrders={orders([])}
        now={() => NOW}
        {...props}
      />
    </MemoryRouter>,
  );

describe('Mis cursos', () => {
  it('agrupa por materia y bloque, con la barra de avance y sin porcentaje cuando es desconocido', async () => {
    renderMine();
    expect(screen.getByRole('status')).toHaveTextContent(text.loading);
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(within(subject).getByRole('heading', { level: 3, name: 'Bloque uno' })).toBeVisible();
    const one = within(subject).getByRole('link', { name: 'Clase uno' });
    expect(one).toHaveAttribute('href', `/clase/${IDS.lesson1}`);
    expect(within(subject).getByRole('progressbar', { name: /Clase uno, visto 50 %/ })).toBeVisible();
    expect(within(subject).getByText('Visto 50 %')).toBeVisible();
    // La clase con avance desconocido no muestra porcentaje ni barra
    expect(within(subject).getByRole('link', { name: 'Clase dos' })).toBeVisible();
    expect(within(subject).getAllByRole('progressbar')).toHaveLength(1);
    expect(subject).toHaveTextContent('Tu acceso vence el 9 de diciembre de 2027');
    expect(screen.queryByText(text.soonBadge)).toBeNull();
  });

  it('avisa cuando faltan 30 días o menos', async () => {
    // 20 días después de NOW
    renderMine({ loadCourseLessons: courses('2027-02-04T12:00:00Z') });
    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent(text.soonBadge);
    expect(note).toHaveTextContent('Tu acceso vence en 20 días, el 4 de febrero de 2027');
  });

  it('con 31 días todavía no avisa', async () => {
    renderMine({ loadCourseLessons: courses('2027-02-15T12:00:00Z') });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('pagos en espera arriba, con forma de pago, fecha límite y enlace a la orden', async () => {
    renderMine({ loadOrders: orders([order(), order({ id: 'x', status: 'paid' })]) });
    const section = await screen.findByRole('region', { name: text.pendingTitle });
    expect(within(section).getAllByRole('listitem')).toHaveLength(1);
    expect(section).toHaveTextContent('Bloque uno');
    expect(section).toHaveTextContent(t.lanes.commerce.purchase.methods.oxxo.label);
    expect(section).toHaveTextContent('Paga antes del 20 de enero de 2027');
    expect(within(section).getByRole('link', { name: /Ver cómo pagar/ })).toHaveAttribute(
      'href',
      `/compra/resultado?orden=${IDS.order}`,
    );
  });

  it('una ficha vencida o sin pagos en espera no muestra la sección', async () => {
    renderMine({ loadOrders: orders([order({ expiresAt: '2027-01-10T12:00:00Z' })]) });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByText(text.pendingTitle)).toBeNull();
  });

  it('si fallan los pagos, los cursos se ven igual', async () => {
    renderMine({ loadOrders: () => Promise.resolve({ ok: false, reason: 'failed' }) });
    expect(await screen.findByRole('region', { name: 'Materia de prueba' })).toBeVisible();
  });

  it('sin cursos invita a la tienda', async () => {
    renderMine({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: { subjects: [] } }) });
    expect(await screen.findByText(text.emptyTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.goToStore })).toHaveAttribute('href', '/tienda');
  });

  it('en otro dispositivo manda a Configuración, Dispositivos', async () => {
    renderMine({ loadCourseLessons: () => Promise.resolve({ ok: false, reason: 'device' }) });
    expect(await screen.findByText(text.deviceTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.devicesLink })).toHaveAttribute(
      'href',
      '/acceso/dispositivos',
    );
  });

  it('un fallo reintenta', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true, courses: myCourses() });
    renderMine({ loadCourseLessons: load });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.errorTitle);
    fireEvent.click(within(alert).getByRole('button'));
    expect(await screen.findByRole('region', { name: 'Materia de prueba' })).toBeVisible();
  });
});
