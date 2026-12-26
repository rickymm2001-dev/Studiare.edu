// @vitest-environment jsdom
// Inicio de Administración. Las cuentas de cada tarjeta con sus bordes, y la pantalla con datos, vacía, con pocos datos y
// con una tarjeta caída que no se lleva a las demás. Todos los datos son inventados
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMxn } from '@/data/admin/courses/money';
import type { FoundOrder } from '@/data/admin/orders/types';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { SalesInsightsApi, SalesSeries } from '@/data/admin/sales/types';
import type { ClientErrorRow } from '@/data/cloud/clientErrors';
import type { AdminDeletions, DeletionRequest } from '@/data/courses/deletion/types';
import { boardsText } from '@/i18n/lanes/boards';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { NO_ATTENTION } from '../attention';
import { AdminHomeContext } from './homeContext';
import { AdminHomeSection } from './AdminHomeSection';
import {
  errorCountsOf,
  glanceOf,
  newStudentsOf,
  pendingOf,
  readDeletionRequests,
  readNewStudentsCard,
  topSellersOf,
  TOP_MIN_ORDERS,
  type AdminHomeReaders,
} from './homeData';

vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve(null) };
});
vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const text = panelHomeText.admin;
const NOW = new Date('2027-02-10T18:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

const order = (over: Partial<FoundOrder>): FoundOrder => ({
  id: 'o1',
  userId: 'u1',
  alias: 'Alumna de prueba',
  email: null,
  kind: 'subject',
  title: 'Curso A',
  listPriceMxn: 10,
  creditsAppliedMxn: 0,
  chargedMxn: 10,
  method: 'card',
  status: 'paid',
  createdAt: daysAgo(1),
  paidAt: daysAgo(1),
  incidentCount: 0,
  discountMxn: 0,
  provider: null,
  couponCode: null,
  checkoutId: null,
  expiresAt: null,
  ...over,
});
const series = (days: number): SalesSeries => ({
  bucket: 'day',
  points: Array.from({ length: days }, (_, i) => ({
    start: daysAgo(days - 1 - i),
    incomeMxn: 1,
    students: 1,
  })),
  totalMxn: days,
  previousMxn: 0,
});
const student = (id: string, days: number): DirectoryRow => ({
  userId: id,
  alias: `alias ${id}`,
  fullName: null,
  email: null,
  university: null,
  role: 'student',
  promoter: false,
  courses: 0,
  createdAt: daysAgo(days),
});

describe('cuentas de Inicio', () => {
  it('hoy, 7 días y el mes salen de sumar los días de la serie', () => {
    expect(glanceOf(series(32))).toEqual({ todayMxn: 1, weekMxn: 7, monthMxn: 32 });
  });

  it('si no llegaron todas las pendientes no da un total corto', () => {
    const rows = [order({ id: 'a' }), order({ id: 'b' })];
    expect(pendingOf(rows, 2).amountMxn).toBe(20);
    expect(pendingOf(rows, 3).amountMxn).toBeNull();
  });

  it('cuenta los alumnos de 7 y de 30 días, y dice cuando puede haber más', () => {
    const rows = [student('a', 1), student('b', 6), student('c', 20), student('d', 40)];
    expect(newStudentsOf({ rows, total: 4 }, NOW)).toMatchObject({
      week: 2,
      month: 3,
      weekMore: false,
      monthMore: false,
    });
    expect(newStudentsOf({ rows: rows.slice(0, 3), total: 90 }, NOW)).toMatchObject({
      monthMore: true,
      weekMore: false,
    });
  });

  it('los alumnos nuevos salen de la base sin las migradas, y con la base de antes de Personas', async () => {
    const counted = {
      week: 1,
      month: 3,
      weekMigrated: 0,
      monthMigrated: 120,
      latest: [{ id: 'a', name: null, createdAt: daysAgo(1) }],
    };
    const listed = vi.fn(() =>
      Promise.resolve({ ok: true as const, value: { rows: [student('a', 1)], total: 1 } }),
    );
    expect(
      await readNewStudentsCard(() => Promise.resolve({ ok: true, value: counted }), listed, NOW),
    ).toEqual({
      ok: true,
      value: {
        week: 1,
        month: 3,
        weekMore: false,
        monthMore: false,
        latest: counted.latest,
        migrated: { week: 0, month: 120 },
      },
    });
    expect(listed).not.toHaveBeenCalled();
    // Sin la función cuenta con Personas, que no sabe cuáles son migradas
    const before = await readNewStudentsCard(
      () => Promise.resolve({ ok: false, reason: 'unavailable' }),
      listed,
      NOW,
    );
    expect(before).toMatchObject({ ok: true, value: { week: 1, month: 1 } });
    expect(before.ok && before.value.migrated).toBeUndefined();
    // Una falla de la función se dice, no se cubre con el conteo de antes
    listed.mockClear();
    expect(
      await readNewStudentsCard(
        () => Promise.resolve({ ok: false, reason: 'failed' }),
        listed,
        NOW,
      ),
    ).toEqual({ ok: false });
    expect(listed).not.toHaveBeenCalled();
  });

  it('lo más vendido junta por producto y deja fuera lo que no se pagó en el periodo', () => {
    const rows = [
      order({ id: '1' }),
      order({ id: '2', title: 'Curso B' }),
      order({ id: '3', title: 'Curso B' }),
      order({ id: '4', paidAt: daysAgo(60) }),
      order({ id: '5', paidAt: null }),
    ];
    const top = topSellersOf(rows, rows.length, daysAgo(29).slice(0, 10));
    expect(top.orders).toBe(3);
    expect(top.rows.map((row) => [row.title, row.orders])).toEqual([
      ['Curso B', 2],
      ['Curso A', 1],
    ]);
  });

  it('los errores de hace más de 7 días no cuentan', () => {
    const row = (days: number, occurrences: number, fingerprint: string) =>
      ({ last_seen: daysAgo(days), occurrences, fingerprint }) as ClientErrorRow;
    expect(errorCountsOf([row(1, 3, 'a'), row(2, 1, 'a'), row(9, 50, 'b')], NOW)).toMatchObject({
      times: 4,
      kinds: 1,
      lastSeen: daysAgo(1),
    });
  });
});

const ok =
  <T,>(value: T) =>
  () =>
    Promise.resolve({ ok: true as const, value });
const EMPTY: AdminHomeReaders = {
  glance: ok({ todayMxn: 0, weekMxn: 0, monthMxn: 0 }),
  pending: ok({ total: 0, amountMxn: 0, latest: [] }),
  students: ok({ week: 0, month: 0, weekMore: false, monthMore: false, latest: [] }),
  top: ok({ orders: 0, capped: false, rows: [] }),
  videos: ok({ failed: 0, review: 0, processing: 0 }),
  errors: ok({ times: 0, kinds: 0, more: false, lastSeen: null }),
  deletions: ok(0),
};
const sales = {
  series: () => Promise.resolve({ ok: true, value: series(32) }),
  byInstructor: () => Promise.resolve({ ok: true, value: [] }),
  royaltySplit: () => Promise.resolve({ ok: true, value: [] }),
} as unknown as SalesInsightsApi;

const show = (readers: Partial<AdminHomeReaders> = {}, api = sales) =>
  render(
    <MemoryRouter>
      <AdminHomeContext
        value={{
          attention: NO_ATTENTION,
          lines: {},
          version: 0,
          recount: vi.fn(),
          sections: [],
          sales: api,
          readers: { ...EMPTY, ...readers },
        }}
      >
        <AdminHomeSection />
      </AdminHomeContext>
    </MemoryRouter>,
  );
const card = (title: string) => within(screen.getByRole('region', { name: title }));

describe('AdminHomeSection', () => {
  it('sin nada, cada tarjeta lo dice, con su periodo y su enlace', async () => {
    show();
    const { paths } = panelsNav;
    for (const [copy, to] of [
      [text.pending, paths.adminSales],
      [text.students, paths.adminPeople],
      [text.top, paths.adminCourses],
      [text.videos, paths.adminCourses],
      [text.errors, paths.adminSite],
    ] as const) {
      expect(await card(copy.title).findByText(copy.empty)).toBeVisible();
      expect(card(copy.title).getByText(copy.period)).toBeVisible();
      expect(card(copy.title).getByRole('link', { name: copy.link })).toHaveAttribute('href', to);
    }
  });

  it('con datos da las cifras de cada una', async () => {
    show({
      pending: ok(pendingOf([order({ status: 'pending', paidAt: null })], 1)),
      videos: ok({ failed: 1, review: 0, processing: 2 }),
    });
    const glance = card(text.glance.title);
    expect(await glance.findByText(formatMxn(7))).toBeVisible();
    expect(glance.getByText(formatMxn(32))).toBeVisible();
    expect(card(text.pending.title).getByText(text.pending.count(1))).toBeVisible();
    expect(card(text.videos.title).getByText(text.videos.failed(1))).toBeVisible();
    expect(card(text.videos.title).getByText(text.videos.processing(2))).toBeVisible();
    expect(card(text.videos.title).queryByText(text.videos.review(0))).toBeNull();
  });

  it('alumnos nuevos dice aparte las cuentas migradas, y sin el dato que pueden ir dentro', async () => {
    const students = { week: 1, month: 2, weekMore: false, monthMore: false, latest: [] };
    show({ students: ok({ ...students, migrated: { week: 5, month: 120 } }) });
    const box = () => card(text.students.title);
    expect(await box().findByText(text.students.migrated(120))).toBeVisible();
    expect(box().queryByText(text.students.mayIncludeMigrated)).toBeNull();
    cleanup();
    show({ students: ok({ ...students, migrated: { week: 0, month: 0 } }) });
    expect(await box().findByText(text.students.month(2, false))).toBeVisible();
    expect(box().queryByText(text.students.migrated(0))).toBeNull();
    expect(box().queryByText(text.students.mayIncludeMigrated)).toBeNull();
    cleanup();
    show({ students: ok(students) });
    expect(await box().findByText(text.students.mayIncludeMigrated)).toBeVisible();
    cleanup();
    // Sin alumnos nuevos, pero con cuentas cargadas en el mes
    show({ students: ok({ ...students, week: 0, month: 0, migrated: { week: 0, month: 7 } }) });
    expect(await box().findByText(text.students.empty)).toBeVisible();
    expect(box().getByText(text.students.migrated(7))).toBeVisible();
  });

  it('con muy pocas compras lo más vendido sigue calibrando', async () => {
    show({ top: ok({ orders: TOP_MIN_ORDERS - 1, capped: false, rows: [] }) });
    expect(await card(text.top.title).findByText(new RegExp(text.top.unit))).toBeVisible();
  });

  it('una tarjeta caída y una gráfica que truena no se llevan a las demás', async () => {
    show(
      { students: () => Promise.reject(new Error('sin red')) },
      { ...sales, series: () => Promise.reject(new Error('sin red')) },
    );
    expect(await card(text.students.title).findByRole('alert')).toHaveTextContent(
      panelFrameText.card.failed,
    );
    expect(await card(text.glance.title).findByRole('alert')).toBeVisible();
    expect(await card(text.pending.title).findByText(text.pending.empty)).toBeVisible();
    expect(await card(text.errors.title).findByText(text.errors.empty)).toBeVisible();
  });
});

describe('solicitudes para eliminar cursos en Por atender', () => {
  const board = boardsText.admin;
  const attention = () => card(text.attention.title);
  const listOf = (n: number) =>
    vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        value: {
          pending: Array.from({ length: n }, () => ({}) as DeletionRequest),
          removed: [],
        } satisfies AdminDeletions,
      }),
    );

  it.each([
    [1, '1 solicitud para eliminar un curso'],
    [2, '2 solicitudes para eliminar cursos'],
  ])('con %i pendientes lo dice y lleva a Cursos', async (n, label) => {
    const list = listOf(n);
    show({ deletions: () => readDeletionRequests({ list }, true) });
    expect(await attention().findByRole('link', { name: label })).toHaveAttribute(
      'href',
      panelsNav.paths.adminCourses,
    );
    expect(attention().queryByText(board.nothing)).toBeNull();
  });

  it('con cero pendientes no sale nada', async () => {
    const list = listOf(0);
    show({ deletions: () => readDeletionRequests({ list }, true) });
    expect(await attention().findByText(board.nothing)).toBeVisible();
    expect(attention().queryByRole('link')).toBeNull();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('con la bandera apagada no llama al servidor', async () => {
    const list = listOf(3);
    show({ deletions: () => readDeletionRequests({ list }, false) });
    expect(await attention().findByText(board.nothing)).toBeVisible();
    expect(list).not.toHaveBeenCalled();
  });

  it.each([
    [
      'contesta con falla',
      () => Promise.resolve({ ok: false as const, reason: 'network' as const }),
    ],
    ['truena', () => Promise.reject(new Error('sin red'))],
  ])('si la lectura %s, dice que falta revisar y deja reintentar', async (_, list) => {
    show({ deletions: () => readDeletionRequests({ list }, true) });
    expect(await attention().findByText(board.incomplete)).toBeVisible();
    expect(attention().getByRole('button', { name: board.checkAgain })).toBeVisible();
    expect(attention().queryByText(board.nothing)).toBeNull();
    expect(await card(text.pending.title).findByText(text.pending.empty)).toBeVisible();
  });

  it('sin la función en el servidor no falta revisar nada', async () => {
    const list = () => Promise.resolve({ ok: false as const, reason: 'unavailable' as const });
    show({ deletions: () => readDeletionRequests({ list }, true) });
    expect(await attention().findByText(board.nothing)).toBeVisible();
    expect(attention().queryByText(board.incomplete)).toBeNull();
  });
});
