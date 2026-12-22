import { describe, expect, it, vi } from 'vitest';
import type { FoundOrder, OrderSearchApi } from '@/data/admin/orders/types';
import { NO_ORDER_FILTERS } from '@/data/admin/orders/types';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { EXPORT_MAX_ROWS, EXPORT_PAGE_SIZE, buildOrdersCsv, collectOrders } from './ordersCsv';

const copy = panelsLaneText.courseAdmin.orders;
const AT = '2027-03-10T12:00:00+00:00';

const order = (patch: Partial<FoundOrder> = {}): FoundOrder => ({
  id: '11111111-1111-4111-8111-111111111111',
  userId: '22222222-2222-4222-8222-222222222222',
  alias: 'Ana',
  email: 'ana@prueba.test',
  kind: 'lesson',
  title: 'Clase de prueba',
  listPriceMxn: 10,
  creditsAppliedMxn: 0,
  discountMxn: 1,
  chargedMxn: 9,
  method: 'card',
  provider: 'stripe',
  status: 'paid',
  createdAt: AT,
  paidAt: AT,
  expiresAt: null,
  couponCode: 'PRUEBA',
  checkoutId: null,
  incidentCount: 0,
  ...patch,
});

describe('buildOrdersCsv', () => {
  it('lleva un encabezado por columna y un renglón por compra, con retorno y salto al final', () => {
    const csv = buildOrdersCsv([order(), order({ id: '33333333-3333-4333-8333-333333333333' })]);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[3]).toBe('');
    expect(lines[0]).toBe(copy.exportCsv.headers.map((header) => `"${header}"`).join(','));
    expect(lines[1]?.split('","')).toHaveLength(copy.exportCsv.headers.length);
  });

  it('pone los textos en español, los montos como número, la fecha en la hora de la app y lo que falta vacío', () => {
    const [, line] = buildOrdersCsv([
      order({ method: 'oxxo', status: 'pending', paidAt: null, couponCode: null, provider: null }),
    ]).split('\r\n');
    expect(line).toBe(
      [
        '"2027-03-10 06:00"',
        '""',
        '"Ana"',
        '"ana@prueba.test"',
        '"Clase de prueba"',
        `"${copy.kinds.lesson}"`,
        '"10"',
        '"0"',
        '"1"',
        '"9"',
        '""',
        `"${copy.methods.oxxo}"`,
        '""',
        `"${copy.statuses.pending}"`,
        '"0"',
        '"11111111-1111-4111-8111-111111111111"',
        '""',
      ].join(','),
    );
  });

  it('una compra que cubrieron los créditos sale con Créditos y sin pasarela', () => {
    const csv = buildOrdersCsv([order({ creditsAppliedMxn: 9, chargedMxn: 0 })]);
    expect(csv).toContain(`"${copy.creditsMethod}",""`);
    expect(csv).not.toContain(copy.detail.providers.stripe);
  });

  it('un alias que parece fórmula lleva apóstrofo y las comillas van dobles', () => {
    const csv = buildOrdersCsv([order({ alias: '=SUMA(A1)', title: 'Clase "uno"' })]);
    expect(csv).toContain(`"'=SUMA(A1)"`);
    expect(csv).toContain('"Clase ""uno"""');
  });

  it('un método o un tipo que no se conoce sale tal cual', () => {
    const csv = buildOrdersCsv([order({ method: 'otro', kind: 'paquete' })]);
    expect(csv).toContain('"otro"');
    expect(csv).toContain('"paquete"');
  });
});

describe('collectOrders', () => {
  const many = (n: number, from: number) =>
    Array.from({ length: n }, (_, index) => order({ title: `Compra ${String(from + index)}` }));

  it('con una sola página hace una sola llamada con los mismos filtros', async () => {
    const search = vi
      .fn<OrderSearchApi['search']>()
      .mockResolvedValue({ ok: true, value: { rows: many(3, 0), total: 3 } });
    const filters = { ...NO_ORDER_FILTERS, email: 'ana' };
    const result = await collectOrders(search, filters);
    expect(result).toMatchObject({ ok: true, value: { total: 3 } });
    expect(result.ok && result.value.rows).toHaveLength(3);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith(filters, { limit: EXPORT_PAGE_SIZE, offset: 0 });
  });

  it('pide las páginas que faltan con su inicio', async () => {
    const total = EXPORT_PAGE_SIZE + 2;
    const search = vi
      .fn<OrderSearchApi['search']>()
      .mockResolvedValueOnce({ ok: true, value: { rows: many(EXPORT_PAGE_SIZE, 0), total } })
      .mockResolvedValueOnce({ ok: true, value: { rows: many(2, EXPORT_PAGE_SIZE), total } });
    const result = await collectOrders(search, NO_ORDER_FILTERS);
    expect(result.ok && result.value.rows).toHaveLength(total);
    expect(search).toHaveBeenNthCalledWith(2, NO_ORDER_FILTERS, {
      limit: EXPORT_PAGE_SIZE,
      offset: EXPORT_PAGE_SIZE,
    });
  });

  it('se detiene en el tope y dice cuántas había', async () => {
    const total = EXPORT_MAX_ROWS + 500;
    const search = vi
      .fn<OrderSearchApi['search']>()
      .mockImplementation((_filters, page) =>
        Promise.resolve({ ok: true, value: { rows: many(page.limit, page.offset), total } }),
      );
    const result = await collectOrders(search, NO_ORDER_FILTERS);
    expect(result.ok && result.value.rows).toHaveLength(EXPORT_MAX_ROWS);
    expect(result).toMatchObject({ ok: true, value: { total } });
    expect(search).toHaveBeenCalledTimes(EXPORT_MAX_ROWS / EXPORT_PAGE_SIZE);
  });

  it('si una página llega vacía antes de tiempo no se queda dando vueltas', async () => {
    const search = vi
      .fn<OrderSearchApi['search']>()
      .mockResolvedValueOnce({ ok: true, value: { rows: many(2, 0), total: 9 } })
      .mockResolvedValue({ ok: true, value: { rows: [], total: 0 } });
    const result = await collectOrders(search, NO_ORDER_FILTERS);
    expect(result.ok && result.value.rows).toHaveLength(2);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('si una página falla, falla todo y no baja a medias', async () => {
    const search = vi
      .fn<OrderSearchApi['search']>()
      .mockResolvedValueOnce({ ok: true, value: { rows: many(EXPORT_PAGE_SIZE, 0), total: 5000 } })
      .mockResolvedValueOnce({ ok: false, reason: 'network' });
    expect(await collectOrders(search, NO_ORDER_FILTERS)).toEqual({
      ok: false,
      reason: 'network',
    });
  });
});
