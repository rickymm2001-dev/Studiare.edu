// Al volver de Stripe la página se abre de cero. La pantalla de resultado y el botón de pagar esperan a que la sesión
// se revise y a que el SDK de la nube cargue, en lugar de pedir con la llave pública y decir que la cuenta está en otro
// dispositivo (hallazgos de las pruebas e2e de H1)
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cloudState = vi.hoisted(() => ({
  current: null as SupabaseClient | null,
  loaded: null as SupabaseClient | null,
  loadCalls: 0,
}));

vi.mock('@/data/cloud/client', () => ({
  cloudConfigured: () => true,
  getCloud: () => cloudState.current,
  loadCloud: () => {
    cloudState.loadCalls += 1;
    cloudState.current = cloudState.loaded;
    return Promise.resolve(cloudState.loaded);
  },
}));

import { useCloud } from '@/app/cloudState';
import { defaultLoadOrders } from '@/features/store/loaders';
import { loadWithCloud, startWithCloud } from './cloudLoaders';

const ORDER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const PRODUCT = '6a1b2c3d-4e5f-4a52-9d1e-3f9c1c2e5b7a';

const rpcCalls: string[] = [];
const fakeCloud = (): SupabaseClient =>
  ({
    rpc: (name: string) => {
      rpcCalls.push(`${name}:${useCloud.getState().state.status}`);
      return Promise.resolve({
        error: null,
        data: [
          {
            id: ORDER,
            status: 'paid',
            method: 'card',
            title: 'Curso de prueba',
            charged_mxn: 1,
            paid_at: null,
            expires_at: null,
            has_access: true,
          },
        ],
      });
    },
    functions: {
      invoke: () =>
        Promise.resolve({
          error: null,
          data: { status: 'pending_payment', orderId: ORDER, method: 'oxxo' },
        }),
    },
  }) as unknown as SupabaseClient;

it('los cargadores de Mis cursos y la clase esperan la sesión igual', async () => {
  cloudState.current = fakeCloud();
  useCloud.setState({ state: { status: 'checking' } });
  const pending = defaultLoadOrders();
  await Promise.resolve();
  expect(rpcCalls).toEqual([]);
  useCloud.setState({ state: { status: 'signed-out' } });
  await pending;
  expect(rpcCalls).toEqual(['my_orders:signed-out']);
});

describe('esperas de la compra', () => {
  beforeEach(() => {
    cloudState.current = null;
    cloudState.loaded = null;
    cloudState.loadCalls = 0;
    rpcCalls.length = 0;
    useCloud.setState({ state: { status: 'off' } });
  });

  it('el resultado espera a que la nube cargue si todavía no está, y lee la orden', async () => {
    cloudState.loaded = fakeCloud();
    const result = await loadWithCloud(ORDER);
    expect(cloudState.loadCalls).toBe(1);
    expect(result.ok).toBe(true);
  });

  it('el resultado con la nube ya cargada no la vuelve a cargar', async () => {
    cloudState.current = fakeCloud();
    const result = await loadWithCloud(ORDER);
    expect(cloudState.loadCalls).toBe(0);
    expect(result.ok).toBe(true);
  });

  it('el resultado sin nube configurada falla sin lanzar', async () => {
    expect(await loadWithCloud(ORDER)).toEqual({ ok: false, reason: 'failed' });
  });

  it('el resultado no pide nada mientras la sesión se revisa', async () => {
    cloudState.current = fakeCloud();
    useCloud.setState({ state: { status: 'checking' } });
    const pending = loadWithCloud(ORDER);
    await Promise.resolve();
    expect(rpcCalls).toEqual([]);
    useCloud.setState({ state: { status: 'signed-out' } });
    const result = await pending;
    expect(result.ok).toBe(true);
    expect(rpcCalls).toEqual(['my_order_status:signed-out']);
  });

  it('el botón de pagar también espera la sesión y la nube', async () => {
    cloudState.loaded = fakeCloud();
    useCloud.setState({ state: { status: 'checking' } });
    const pending = startWithCloud(PRODUCT, 'oxxo');
    await Promise.resolve();
    expect(cloudState.loadCalls).toBe(0);
    useCloud.setState({ state: { status: 'signed-out' } });
    const result = await pending;
    expect(cloudState.loadCalls).toBe(1);
    expect(result).toMatchObject({ ok: true, kind: 'pending_payment' });
  });
});
