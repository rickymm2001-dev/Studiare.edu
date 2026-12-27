import { describe, expect, it, vi } from 'vitest';
import {
  listAllWaitlist,
  listWaitlist,
  loadWaitlistCounts,
  removeWaitlistEntry,
  WAITLIST_EXPORT_PAGE_SIZE,
  type WaitlistAdminCloud,
} from './waitlistAdmin';

const AT = '2027-01-10T12:00:00.000Z';
const row = (n: number, patch: object = {}) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  slug: 'investigacion',
  name: `Persona ${String(n)}`,
  email: `p${String(n)}@ejemplo.mx`,
  interest: 'thesis',
  interest_other: null,
  stage: null,
  referral_code: null,
  discount_pct: 20,
  discount_days: 14,
  created_at: AT,
  ...patch,
});

// La consulta de origen contesta vacía. Sus casos van en su propia prueba
const cloudWith = (reply: { data?: unknown; error?: unknown }) => {
  const rpc = vi.fn((name: string, _args?: unknown) =>
    Promise.resolve(
      name === 'admin_waitlist_origins'
        ? { data: [], error: null }
        : { data: reply.data ?? null, error: reply.error ?? null },
    ),
  );
  return { cloud: { rpc } as unknown as WaitlistAdminCloud, rpc };
};

describe('listWaitlist', () => {
  it('pide la página con su desplazamiento y traduce los renglones', async () => {
    const { cloud, rpc } = cloudWith({
      data: [row(1, { stage: 'clinical', interest: 'other', interest_other: 'Congreso' })],
    });
    const result = await listWaitlist(cloud, null, 2, 25);
    expect(rpc).toHaveBeenCalledWith('admin_list_waitlist', {
      p_slug: null,
      p_limit: 25,
      p_offset: 50,
    });
    expect(result).toMatchObject({
      ok: true,
      value: [
        {
          email: 'p1@ejemplo.mx',
          stage: 'clinical',
          interest: 'other',
          interestOther: 'Congreso',
          discountPct: 20,
        },
      ],
    });
  });

  it('con un curso pide solo los suyos, en la lista, en los conteos y en el CSV', async () => {
    const { cloud, rpc } = cloudWith({ data: [row(1)] });
    await listWaitlist(cloud, 'investigacion', 0);
    await listAllWaitlist(cloud, 'investigacion');
    await loadWaitlistCounts(cloud, 'investigacion');
    const calls = rpc.mock.calls as unknown as [string, { p_slug: string }][];
    const asked = calls
      .filter(([name]) => name !== 'admin_waitlist_origins')
      .map(([name, args]) => [name, args.p_slug]);
    expect(asked).toEqual([
      ['admin_list_waitlist', 'investigacion'],
      ['admin_list_waitlist', 'investigacion'],
      ['admin_waitlist_counts', 'investigacion'],
    ]);
  });

  it('marca de qué encuesta viene cada registro con lo que dice la base, y sin ella lee la nota de antes', async () => {
    const lista = [
      row(1, { interest: 'thesis' }),
      row(2, { interest: 'other', interest_other: 'Encuesta de Paco' }),
      row(3),
    ];
    const rpc = vi.fn((name: string, args: { p_ids?: string[] }) =>
      Promise.resolve(
        name === 'admin_waitlist_origins'
          ? { data: [{ id: args.p_ids?.[0], source: 'survey_noe' }], error: null }
          : { data: lista, error: null },
      ),
    );
    const result = await listWaitlist({ rpc } as unknown as WaitlistAdminCloud, null, 0);
    expect(rpc).toHaveBeenCalledWith('admin_waitlist_origins', {
      p_ids: lista.map((item) => item.id),
    });
    expect(result.ok && result.value.map((item) => item.origin)).toEqual(['noe', 'paco', null]);

    // La base sin la función todavía (PGRST202). La lista sale igual, con la nota
    const sinFuncion = vi.fn((name: string) =>
      Promise.resolve(
        name === 'admin_waitlist_origins'
          ? { data: null, error: { code: 'PGRST202' } }
          : { data: lista, error: null },
      ),
    );
    const before = await listWaitlist(
      { rpc: sinFuncion } as unknown as WaitlistAdminCloud,
      null,
      0,
    );
    expect(before.ok && before.value.map((item) => item.origin)).toEqual([null, 'paco', null]);

    // Con la función, cualquier otra falla detiene la página. Con la migración aplicada la nota ya no está
    for (const [reply, reason] of [
      [{ data: null, error: { code: '42501' } }, 'not_admin'],
      [{ data: null, error: { code: '500' } }, 'unknown'],
      [{ data: [{ id: 'no-es-uuid', source: 'survey_noe' }], error: null }, 'unknown'],
    ] as const) {
      const falla = vi.fn((name: string) =>
        Promise.resolve(name === 'admin_waitlist_origins' ? reply : { data: lista, error: null }),
      );
      expect(await listWaitlist({ rpc: falla } as unknown as WaitlistAdminCloud, null, 0)).toEqual({
        ok: false,
        reason,
      });
    }
    const caida = vi.fn((name: string) =>
      name === 'admin_waitlist_origins'
        ? Promise.reject(new Error('red'))
        : Promise.resolve({ data: lista, error: null }),
    );
    expect(await listWaitlist({ rpc: caida } as unknown as WaitlistAdminCloud, null, 0)).toEqual({
      ok: false,
      reason: 'network',
    });
    expect(
      await listAllWaitlist({ rpc: caida } as unknown as WaitlistAdminCloud, null),
    ).toMatchObject({ ok: false });
  });

  it('traduce quién no puede, la sesión caída, la red y un dato raro', async () => {
    expect(await listWaitlist(cloudWith({ error: { code: '42501' } }).cloud, null, 0)).toEqual({
      ok: false,
      reason: 'not_admin',
    });
    expect(await listWaitlist(cloudWith({ error: { code: '28000' } }).cloud, null, 0)).toEqual({
      ok: false,
      reason: 'no_session',
    });
    expect(await listWaitlist(cloudWith({ error: { message: 'x' } }).cloud, null, 0)).toEqual({
      ok: false,
      reason: 'network',
    });
    expect(
      await listWaitlist(cloudWith({ data: [row(1, { interest: 'dinero' })] }).cloud, null, 0),
    ).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('loadWaitlistCounts y removeWaitlistEntry', () => {
  it('lee los conteos', async () => {
    const data = { total: '3', byInterest: { thesis: 2, publish: 1 }, byStage: { none: 3 } };
    expect(await loadWaitlistCounts(cloudWith({ data }).cloud, 'investigacion')).toEqual({
      ok: true,
      value: { total: 3, byInterest: { thesis: 2, publish: 1 }, byStage: { none: 3 } },
    });
  });

  it('da de baja y dice si había algo', async () => {
    const { cloud, rpc } = cloudWith({ data: true });
    expect(await removeWaitlistEntry(cloud, row(1).id)).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledWith('admin_remove_waitlist_entry', { p_id: row(1).id });
    expect(
      await removeWaitlistEntry(cloudWith({ error: { code: '42501' } }).cloud, row(1).id),
    ).toEqual({ ok: false, reason: 'not_admin' });
  });
});

describe('listAllWaitlist', () => {
  it('junta las páginas hasta que una viene corta', async () => {
    const full = Array.from({ length: WAITLIST_EXPORT_PAGE_SIZE }, (_, i) => row(i + 1));
    const pages = [full, [row(999)]];
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        name === 'admin_waitlist_origins'
          ? { data: [], error: null }
          : { data: pages.shift() ?? [], error: null },
      ),
    );
    const result = await listAllWaitlist({ rpc } as unknown as WaitlistAdminCloud, null);
    // Dos páginas, cada una con su consulta de origen
    expect(rpc.mock.calls.filter(([name]) => name === 'admin_list_waitlist')).toHaveLength(2);
    expect(result.ok && result.value.length).toBe(WAITLIST_EXPORT_PAGE_SIZE + 1);
  });

  it('se detiene si una página falla', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: '42501' } });
    expect(await listAllWaitlist({ rpc }, null)).toEqual({
      ok: false,
      reason: 'not_admin',
    });
  });
});
