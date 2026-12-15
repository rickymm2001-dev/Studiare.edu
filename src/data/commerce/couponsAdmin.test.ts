import { describe, expect, it, vi } from 'vitest';
import {
  COUPON_CODE,
  createCouponsApi,
  listCoupons,
  removeCoupon,
  updateCoupon,
  type CouponCloud,
} from './couponsAdmin';

const COUPON = '11111111-1111-4111-8111-111111111111';
const PRODUCT = '22222222-2222-4222-8222-222222222222';
const SUBJECT = '33333333-3333-4333-8333-333333333333';
const AT = '2027-03-01T10:00:00.000Z';

function rpcCloud(reply: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as CouponCloud, rpc };
}

const row = {
  id: COUPON,
  code: 'PRUEBA2027',
  kind: 'fixed',
  percent_off: null,
  amount_off_mxn: '35.50',
  valid_from: AT,
  valid_until: null,
  max_redemptions: null,
  max_per_user: 1,
  scope: 'products',
  active: true,
  note: null,
  created_at: AT,
  paid_uses: 2,
  pending_uses: 0,
  over_limit_uses: 0,
  discount_given_mxn: '71.00',
  targets: [{ product_id: PRODUCT, subject_id: null }],
};

describe('la lista', () => {
  it('trae los productos y las materias que cubre, para poder editarlo', async () => {
    const { cloud } = rpcCloud({
      data: [
        row,
        { ...row, scope: 'subjects', targets: [{ product_id: null, subject_id: SUBJECT }] },
        { ...row, scope: 'all', targets: [] },
      ],
    });
    const result = await listCoupons(cloud);
    expect(result).toMatchObject({
      ok: true,
      value: [
        { value: 35.5, productIds: [PRODUCT], subjectIds: [], targetCount: 1 },
        { productIds: [], subjectIds: [SUBJECT], targetCount: 1 },
        { productIds: [], subjectIds: [], targetCount: 0 },
      ],
    });
  });
});

describe('editar', () => {
  it('manda solo lo que cambia', async () => {
    const { cloud, rpc } = rpcCloud({ data: true });
    expect(await updateCoupon(cloud, COUPON, { kind: 'percent', value: 15 })).toEqual({
      ok: true,
      value: true,
    });
    expect(rpc).toHaveBeenCalledWith('admin_update_coupon', {
      p_coupon: COUPON,
      p_patch: { kind: 'percent', value: 15 },
    });
  });

  it('con un alcance solo viaja la lista de ese alcance', async () => {
    const { cloud, rpc } = rpcCloud({ data: true });
    const lists = { productIds: [PRODUCT], subjectIds: [SUBJECT] };
    await updateCoupon(cloud, COUPON, { scope: 'products', ...lists });
    await updateCoupon(cloud, COUPON, { scope: 'subjects', ...lists });
    await updateCoupon(cloud, COUPON, { scope: 'all', ...lists, maxPerUser: 2 });
    expect(rpc.mock.calls.map((args) => (args[1] as { p_patch: unknown }).p_patch)).toEqual([
      { scope: 'products', productIds: [PRODUCT] },
      { scope: 'subjects', subjectIds: [SUBJECT] },
      { scope: 'all', maxPerUser: 2 },
    ]);
  });

  it('deja pasar el texto de la base para decir qué corregir', async () => {
    const { cloud } = rpcCloud({ error: { code: '22023', message: 'El descuento no es válido' } });
    expect(await updateCoupon(cloud, COUPON, { value: 0 })).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'El descuento no es válido',
    });
  });
});

describe('eliminar', () => {
  it('llama a la base y dice si lo quitó', async () => {
    const { cloud, rpc } = rpcCloud({ data: true });
    expect(await removeCoupon(cloud, COUPON)).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledWith('admin_remove_coupon', { p_coupon: COUPON });
    expect(await removeCoupon(rpcCloud({ data: 'sí' }).cloud, COUPON)).toEqual({
      ok: false,
      reason: 'unknown',
    });
    expect(await removeCoupon(rpcCloud({ error: { code: '42501' } }).cloud, COUPON)).toEqual({
      ok: false,
      reason: 'not_admin',
    });
  });

  it('no lanza sin red ni sin la nube configurada', async () => {
    const broken = { rpc: vi.fn().mockRejectedValue(new Error('x')) } as unknown as CouponCloud;
    expect(await removeCoupon(broken, COUPON)).toEqual({ ok: false, reason: 'network' });
    const offline = createCouponsApi(() => Promise.resolve(null));
    expect(await offline.remove(COUPON)).toEqual({ ok: false, reason: 'network' });
  });
});

describe('el código nuevo', () => {
  it.each([
    ['ABC', false],
    ['ABCD', true],
    ['PRUEBA2027', true],
    ['A23456789012345', true],
    ['A234567890123456', false],
    ['CON-GUION', false],
    ['minusculas', false],
  ])('%s', (code, ok) => {
    expect(COUPON_CODE.test(code)).toBe(ok);
  });
});
