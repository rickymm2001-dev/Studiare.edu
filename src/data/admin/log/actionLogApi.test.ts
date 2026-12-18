import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CourseAdminCloud } from '@/data/admin/courses/courseAdminApi';
import * as api from './actionLogApi';
import { createActionLogApi } from './api';
import { NO_LOG_FILTERS } from './types';

const AT = '2027-03-01T10:00:00+00:00';
const PAGE = { limit: 25, offset: 0 };

function rpcCloud(reply: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as CourseAdminCloud, rpc };
}

const wireRow = {
  at: AT,
  source: 'panel',
  action: 'feature_flag_set',
  action_group: 'settings',
  actor_alias: 'Admin de prueba',
  actor_role: 'admin',
  target_alias: null,
  target_label: 'blog',
  target_id: 'blog',
  detail: { enabled: true, before: false },
  total: '41',
};

describe('list', () => {
  it('sin filtros manda todo en null y arma la página con su total', async () => {
    const { cloud, rpc } = rpcCloud({ data: [wireRow] });
    const result = await api.list(cloud, NO_LOG_FILTERS, PAGE);
    expect(rpc).toHaveBeenCalledWith('admin_action_log', {
      p_group: null,
      p_from: null,
      p_to: null,
      p_limit: 25,
      p_offset: 0,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        total: 41,
        rows: [
          {
            at: AT,
            source: 'panel',
            action: 'feature_flag_set',
            group: 'settings',
            actorAlias: 'Admin de prueba',
            actorRole: 'admin',
            targetAlias: null,
            targetLabel: 'blog',
            targetId: 'blog',
            detail: { enabled: true, before: false },
          },
        ],
      },
    });
  });

  it('manda el tipo, las fechas sin espacios y la página', async () => {
    const { cloud, rpc } = rpcCloud({ data: [] });
    await api.list(
      cloud,
      { group: 'prices', from: ' 2027-03-01 ', to: '2027-03-31' },
      { limit: 25, offset: 50 },
    );
    expect(rpc).toHaveBeenCalledWith('admin_action_log', {
      p_group: 'prices',
      p_from: '2027-03-01',
      p_to: '2027-03-31',
      p_limit: 25,
      p_offset: 50,
    });
  });

  it('sin renglones la página viene vacía y en cero', async () => {
    const { cloud } = rpcCloud({ data: [] });
    expect(await api.list(cloud, NO_LOG_FILTERS, PAGE)).toEqual({
      ok: true,
      value: { rows: [], total: 0 },
    });
  });

  it('un tipo o un origen que esta versión no conoce no rompe la lista', async () => {
    const { cloud } = rpcCloud({
      data: [{ ...wireRow, action_group: 'de_otra_version', source: 'otro', detail: null }],
    });
    const result = await api.list(cloud, NO_LOG_FILTERS, PAGE);
    expect(result.ok && result.value.rows[0]).toMatchObject({
      group: 'other',
      source: 'panel',
      detail: {},
    });
  });

  it.each(['PGRST202', '42883'])('con %s el servidor todavía no tiene la función', async (code) => {
    const { cloud } = rpcCloud({ error: { code } });
    expect(await api.list(cloud, NO_LOG_FILTERS, PAGE)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it.each([
    ['42501', 'not_admin'],
    ['28000', 'no_session'],
    ['XX000', 'unknown'],
  ])('traduce el error %s', async (code, reason) => {
    const { cloud } = rpcCloud({ error: { code } });
    expect(await api.list(cloud, NO_LOG_FILTERS, PAGE)).toEqual({ ok: false, reason });
  });

  it('un filtro mal escrito regresa el texto de la base', async () => {
    const message = 'La fecha inicial va antes de la final';
    const { cloud } = rpcCloud({ error: { code: '22023', message } });
    expect(await api.list(cloud, NO_LOG_FILTERS, PAGE)).toEqual({
      ok: false,
      reason: 'invalid',
      message,
    });
  });

  it('una respuesta con otra forma es una falla', async () => {
    const { cloud } = rpcCloud({ data: [{ nada: 1 }] });
    expect(await api.list(cloud, NO_LOG_FILTERS, PAGE)).toEqual({ ok: false, reason: 'unknown' });
  });

  it('sin red no lanza', async () => {
    const cloud = {
      rpc: vi.fn().mockRejectedValue(new Error('sin red')),
    } as unknown as CourseAdminCloud;
    expect(await api.list(cloud, NO_LOG_FILTERS, PAGE)).toEqual({ ok: false, reason: 'network' });
  });
});

describe('createActionLogApi', () => {
  it('sin la nube configurada regresa network', async () => {
    const offline = createActionLogApi(() => Promise.resolve(null));
    expect(await offline.list(NO_LOG_FILTERS, PAGE)).toEqual({ ok: false, reason: 'network' });
  });

  it('con la nube pasa la llamada a su función', async () => {
    const { cloud, rpc } = rpcCloud({ data: [wireRow] });
    const online = createActionLogApi(() => Promise.resolve(cloud as unknown as SupabaseClient));
    const result = await online.list(NO_LOG_FILTERS, PAGE);
    expect(result.ok && result.value.total).toBe(41);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
