import { describe, expect, it, vi } from 'vitest';
import type { CourseAdminCloud } from '@/data/admin/courses/courseAdminApi';
import { createOrderSearchApi } from './api';
import * as api from './orderSearchApi';
import { NO_ORDER_FILTERS } from './types';

const ORDER = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const CHECKOUT = '33333333-3333-4333-8333-333333333333';
const GRANT = '44444444-4444-4444-8444-444444444444';
const AT = '2027-03-01T10:00:00+00:00';
const PAGE = { limit: 25, offset: 0 };

function rpcCloud(reply: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as CourseAdminCloud, rpc };
}

const wireRow = {
  id: ORDER,
  user_id: USER,
  alias: 'Ana',
  email: 'ana@prueba.test',
  kind: 'lesson',
  title: 'Clase de prueba',
  list_price_mxn: '10.00',
  credits_applied_mxn: 0,
  discount_mxn: '1.00',
  charged_mxn: 9,
  method: 'card',
  provider: 'stripe',
  status: 'paid',
  created_at: AT,
  paid_at: AT,
  expires_at: null,
  coupon_code: 'PRUEBA',
  checkout_id: CHECKOUT,
  incident_count: 0,
  total: 7,
};

const wireDetail = {
  id: ORDER,
  user_id: USER,
  alias: 'Ana',
  email: 'ana@prueba.test',
  status: 'paid',
  method: 'card',
  provider: 'stripe',
  kind: 'lesson',
  title: 'Clase de prueba',
  block_title: 'Unidad de prueba',
  subject_title: 'Curso de prueba',
  access_months: 12,
  currency: 'MXN',
  list_price_mxn: 10,
  credits_applied_mxn: 0,
  discount_mxn: 1,
  charged_mxn: 9,
  coupon_code: 'PRUEBA',
  checkout_id: CHECKOUT,
  checkout_items: 2,
  checkout_charged_mxn: 36,
  checkout_session_id: 'cs_test_prueba',
  payment_intent_id: 'pi_prueba',
  created_at: AT,
  paid_at: AT,
  expires_at: null,
  updated_at: AT,
  incident_count: 1,
  access: {
    id: GRANT,
    scope: 'lesson',
    starts_at: AT,
    ends_at: '2028-03-01T10:00:00+00:00',
    revoked_at: null,
    revoke_reason: null,
    state: 'active',
  },
  refund: {
    status: 'requested',
    payout: null,
    is_exception: false,
    requested_at: AT,
    resolved_at: null,
    stripe_refund_id: null,
    transfer_reference: null,
    transferred_at: null,
  },
  reversal: null,
  dispute: { kind: 'opened', created_at: AT },
};

describe('buscar compras', () => {
  it('manda los filtros en el cuerpo, sin espacios, y lo vacío como null', async () => {
    const { cloud, rpc } = rpcCloud({ data: [] });
    const result = await api.search(
      cloud,
      {
        email: '  ana@prueba.test ',
        from: '2027-03-01',
        to: '',
        status: 'paid',
        method: null,
        reference: ' ',
      },
      { limit: 25, offset: 50 },
    );
    expect(result).toEqual({ ok: true, value: { rows: [], total: 0 } });
    expect(rpc).toHaveBeenCalledWith('admin_search_orders', {
      p_email: 'ana@prueba.test',
      p_from: '2027-03-01',
      p_to: null,
      p_status: 'paid',
      p_method: null,
      p_reference: null,
      p_limit: 25,
      p_offset: 50,
    });
  });

  it('convierte los renglones y toma el total del primero', async () => {
    const { cloud } = rpcCloud({ data: [wireRow] });
    expect(await api.search(cloud, NO_ORDER_FILTERS, PAGE)).toEqual({
      ok: true,
      value: {
        total: 7,
        rows: [
          {
            id: ORDER,
            userId: USER,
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
            checkoutId: CHECKOUT,
            incidentCount: 0,
          },
        ],
      },
    });
  });

  it('un renglón con otra forma es una falla y no una lista vacía', async () => {
    const { cloud } = rpcCloud({ data: [{ ...wireRow, status: 'otro' }] });
    expect(await api.search(cloud, NO_ORDER_FILTERS, PAGE)).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });

  it.each([['PGRST202'], ['42883']])(
    'sin la función en el servidor (%s) la falla es unavailable',
    async (code) => {
      const { cloud } = rpcCloud({ error: { code, message: 'Could not find the function' } });
      expect(await api.search(cloud, NO_ORDER_FILTERS, PAGE)).toEqual({
        ok: false,
        reason: 'unavailable',
      });
      expect(await api.detail(cloud, ORDER)).toEqual({ ok: false, reason: 'unavailable' });
    },
  );

  it('traduce los errores de la base', async () => {
    const invalid = rpcCloud({
      error: { code: '22023', message: 'Escribe al menos tres letras del correo' },
    });
    expect(await api.search(invalid.cloud, NO_ORDER_FILTERS, PAGE)).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Escribe al menos tres letras del correo',
    });
    expect(
      await api.search(rpcCloud({ error: { code: '42501' } }).cloud, NO_ORDER_FILTERS, PAGE),
    ).toEqual({ ok: false, reason: 'not_admin' });
    expect(
      await api.search(rpcCloud({ error: { code: '28000' } }).cloud, NO_ORDER_FILTERS, PAGE),
    ).toEqual({ ok: false, reason: 'no_session' });
    expect(await api.search(rpcCloud({ error: {} }).cloud, NO_ORDER_FILTERS, PAGE)).toEqual({
      ok: false,
      reason: 'network',
    });
    expect(
      await api.search(rpcCloud({ error: { code: 'XX000' } }).cloud, NO_ORDER_FILTERS, PAGE),
    ).toEqual({ ok: false, reason: 'unknown' });
  });

  it('si la llamada lanza, la falla es de red', async () => {
    const cloud = { rpc: vi.fn().mockRejectedValue(new Error('x')) } as unknown as CourseAdminCloud;
    expect(await api.search(cloud, NO_ORDER_FILTERS, PAGE)).toEqual({
      ok: false,
      reason: 'network',
    });
  });
});

describe('el detalle de una orden', () => {
  it('pide la orden y convierte todo, con su acceso, su devolución y su disputa', async () => {
    const { cloud, rpc } = rpcCloud({ data: wireDetail });
    const result = await api.detail(cloud, ORDER);
    expect(rpc).toHaveBeenCalledWith('admin_order_detail', { p_order: ORDER });
    expect(result).toEqual({
      ok: true,
      value: {
        id: ORDER,
        userId: USER,
        alias: 'Ana',
        email: 'ana@prueba.test',
        status: 'paid',
        method: 'card',
        provider: 'stripe',
        kind: 'lesson',
        title: 'Clase de prueba',
        blockTitle: 'Unidad de prueba',
        subjectTitle: 'Curso de prueba',
        accessMonths: 12,
        currency: 'MXN',
        listPriceMxn: 10,
        creditsAppliedMxn: 0,
        discountMxn: 1,
        chargedMxn: 9,
        couponCode: 'PRUEBA',
        checkoutId: CHECKOUT,
        checkoutItems: 2,
        checkoutChargedMxn: 36,
        checkoutSessionId: 'cs_test_prueba',
        paymentIntentId: 'pi_prueba',
        createdAt: AT,
        paidAt: AT,
        expiresAt: null,
        updatedAt: AT,
        incidentCount: 1,
        access: {
          id: GRANT,
          scope: 'lesson',
          startsAt: AT,
          endsAt: '2028-03-01T10:00:00+00:00',
          revokedAt: null,
          revokeReason: null,
          state: 'active',
        },
        refund: {
          status: 'requested',
          payout: null,
          isException: false,
          requestedAt: AT,
          resolvedAt: null,
          stripeRefundId: null,
          transferReference: null,
          transferredAt: null,
        },
        reversal: null,
        dispute: { kind: 'opened', createdAt: AT },
      },
    });
  });

  it('una pagada sin acceso llega con access en null', async () => {
    const { cloud } = rpcCloud({
      data: { ...wireDetail, access: null, refund: null, dispute: null },
    });
    expect(await api.detail(cloud, ORDER)).toMatchObject({
      ok: true,
      value: { status: 'paid', access: null, refund: null, dispute: null },
    });
  });

  it('una orden que no existe es null y no una falla', async () => {
    const { cloud } = rpcCloud({ data: null });
    expect(await api.detail(cloud, ORDER)).toEqual({ ok: true, value: null });
  });

  it('un detalle con otra forma es una falla', async () => {
    const { cloud } = rpcCloud({ data: { ...wireDetail, access: { state: 'otro' } } });
    expect(await api.detail(cloud, ORDER)).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('el objeto que usa la pantalla', () => {
  it('sin la nube configurada cada llamada regresa network', async () => {
    const offline = createOrderSearchApi(() => Promise.resolve(null));
    expect(await offline.search(NO_ORDER_FILTERS, PAGE)).toEqual({ ok: false, reason: 'network' });
    expect(await offline.detail(ORDER)).toEqual({ ok: false, reason: 'network' });
  });

  it('con la nube llama a la base', async () => {
    const { cloud, rpc } = rpcCloud({ data: [] });
    const online = createOrderSearchApi(() => Promise.resolve(cloud as never));
    expect(await online.search(NO_ORDER_FILTERS, PAGE)).toEqual({
      ok: true,
      value: { rows: [], total: 0 },
    });
    expect(rpc).toHaveBeenCalledWith(
      'admin_search_orders',
      expect.objectContaining({ p_limit: 25 }),
    );
  });
});
