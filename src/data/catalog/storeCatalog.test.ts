import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { findBlock, findLesson, findSubject, loadStoreCatalog } from './storeCatalog';

const U = (n: number) => {
  const d = n.toString(16);
  return `${d.repeat(8)}-${d.repeat(4)}-4${d.repeat(3)}-8${d.repeat(3)}-${d.repeat(12)}`;
};

const S1 = U(1);
const S2 = U(2);
const B1 = U(3);
const B2 = U(4);
const L1 = U(5);
const L2 = U(6);
const P_SUBJECT = U(7);
const P_BLOCK = U(8);
const P_LESSON = U(9);

interface Reply {
  data?: unknown;
  error?: unknown;
}

/** Una nube falsa. from(tabla).select(...).eq(...) responde lo que diga la tabla y guarda las columnas pedidas */
function fakeCloud(tables: Record<string, Reply | Error>) {
  const calls: { table: string; columns: string; filters: [string, unknown][] }[] = [];
  const from = vi.fn((table: string) => {
    const call = { table, columns: '', filters: [] as [string, unknown][] };
    calls.push(call);
    const reply = tables[table] ?? { data: [], error: null };
    const builder = {
      select: (columns: string) => {
        call.columns = columns;
        return builder;
      },
      eq: (column: string, value: unknown) => {
        call.filters.push([column, value]);
        return builder;
      },
      then: (resolve: (value: Reply) => unknown, reject: (reason: unknown) => unknown) =>
        (reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply)).then(
          resolve,
          reject,
        ),
    };
    return builder;
  });
  return { cloud: { from } as unknown as SupabaseClient, calls };
}

const base = (): Record<string, Reply> => ({
  subjects: {
    data: [
      { id: S2, slug: 'bioquimica', title: 'Bioquímica', description: '', position: 2 },
      { id: S1, slug: 'anatomia', title: 'Anatomía', description: 'Cuerpo', position: 1 },
    ],
    error: null,
  },
  blocks: {
    data: [
      { id: B2, subject_id: S1, slug: 'abdomen', title: 'Abdomen', description: '', position: 2 },
      { id: B1, subject_id: S1, slug: 'torax', title: 'Tórax', description: '', position: 1 },
      // De una materia que no está publicada. No debe colgar de nada
      {
        id: U(10),
        subject_id: U(11),
        slug: 'huerfano',
        title: 'Huérfano',
        description: '',
        position: 1,
      },
    ],
    error: null,
  },
  lessons: {
    data: [
      {
        id: L2,
        block_id: B1,
        title: 'Faringe',
        description: '',
        duration_seconds: null,
        position: 2,
        is_free_sample: false,
      },
      {
        id: L1,
        block_id: B1,
        title: 'Mediastino',
        description: '',
        duration_seconds: 600,
        position: 1,
        is_free_sample: true,
      },
      {
        id: U(12),
        block_id: U(13),
        title: 'De un bloque sin publicar',
        description: '',
        duration_seconds: 1,
        position: 1,
        is_free_sample: false,
      },
    ],
    error: null,
  },
  products: {
    data: [
      {
        id: P_SUBJECT,
        kind: 'subject',
        lesson_id: null,
        block_id: null,
        subject_id: S1,
        access_months: 12,
      },
      {
        id: P_BLOCK,
        kind: 'block',
        lesson_id: null,
        block_id: B1,
        subject_id: null,
        access_months: 6,
      },
      {
        id: P_LESSON,
        kind: 'lesson',
        lesson_id: L2,
        block_id: null,
        subject_id: null,
        access_months: 3,
      },
      // Un plan y un producto sin precio no son ofertas
      {
        id: U(14),
        kind: 'plan',
        lesson_id: null,
        block_id: null,
        subject_id: null,
        access_months: null,
      },
      {
        id: U(15),
        kind: 'subject',
        lesson_id: null,
        block_id: null,
        subject_id: S2,
        access_months: 12,
      },
    ],
    error: null,
  },
  current_product_prices: {
    data: [
      { product_id: P_SUBJECT, amount_mxn: '1500.00' },
      { product_id: P_BLOCK, amount_mxn: 600 },
      { product_id: P_LESSON, amount_mxn: 99.5 },
    ],
    error: null,
  },
});

describe('loadStoreCatalog', () => {
  it('arma el árbol ordenado con la oferta de cada nodo', async () => {
    const { cloud } = fakeCloud(base());
    const result = await loadStoreCatalog(cloud);
    if (!result.ok) throw new Error('debía salir bien');
    const { subjects } = result.catalog;
    expect(subjects.map((subject) => subject.slug)).toEqual(['anatomia', 'bioquimica']);
    expect(subjects[0]?.offer).toEqual({ productId: P_SUBJECT, priceMxn: 1500, accessMonths: 12 });
    // Sin precio no hay oferta
    expect(subjects[1]?.offer).toBeNull();
    expect(subjects[1]?.blocks).toEqual([]);
    const anatomia = subjects[0];
    expect(anatomia?.blocks.map((block) => block.slug)).toEqual(['torax', 'abdomen']);
    expect(anatomia?.blocks[0]?.offer).toEqual({
      productId: P_BLOCK,
      priceMxn: 600,
      accessMonths: 6,
    });
    expect(anatomia?.blocks[1]?.offer).toBeNull();
    const lessons = anatomia?.blocks[0]?.lessons;
    expect(lessons?.map((lesson) => lesson.title)).toEqual(['Mediastino', 'Faringe']);
    expect(lessons?.[0]).toMatchObject({
      id: L1,
      blockId: B1,
      durationSeconds: 600,
      isFreeSample: true,
      offer: null,
    });
    expect(lessons?.[1]?.offer).toEqual({ productId: P_LESSON, priceMxn: 99.5, accessMonths: 3 });
  });

  it('pide solo columnas de vitrina, lo publicado, lo visible y el precio de un solo pago', async () => {
    const { cloud, calls } = fakeCloud(base());
    await loadStoreCatalog(cloud);
    const by = Object.fromEntries(calls.map((call) => [call.table, call]));
    for (const call of calls) expect(call.columns).not.toContain('*');
    expect(by.subjects?.columns).not.toMatch(/instructor_id|legacy_key/);
    expect(by.subjects?.filters).toEqual([['status', 'published']]);
    expect(by.blocks?.filters).toEqual([['status', 'published']]);
    expect(by.lessons?.filters).toEqual([['status', 'published']]);
    expect(by.products?.filters).toEqual([['visible', true]]);
    expect(by.current_product_prices?.filters).toEqual([['billing', 'one_time']]);
  });

  it('una vitrina vacía es un catálogo vacío', async () => {
    const { cloud } = fakeCloud({});
    expect(await loadStoreCatalog(cloud)).toEqual({ ok: true, catalog: { subjects: [] } });
  });

  it('cualquier fallo da failed', async () => {
    expect(
      await loadStoreCatalog(fakeCloud({ ...base(), blocks: { error: { code: '42501' } } }).cloud),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(
      await loadStoreCatalog(fakeCloud({ ...base(), subjects: new Error('red') }).cloud),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(
      await loadStoreCatalog(
        fakeCloud({ ...base(), subjects: { data: [{ id: 'x' }], error: null } }).cloud,
      ),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(
      await loadStoreCatalog(
        fakeCloud({
          ...base(),
          current_product_prices: {
            data: [{ product_id: P_SUBJECT, amount_mxn: -5 }],
            error: null,
          },
        }).cloud,
      ),
    ).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('findSubject, findBlock y findLesson', () => {
  it('buscan por slug y por id de clase', async () => {
    const result = await loadStoreCatalog(fakeCloud(base()).cloud);
    if (!result.ok) throw new Error('debía salir bien');
    const { catalog } = result;
    expect(findSubject(catalog, 'anatomia')?.id).toBe(S1);
    expect(findSubject(catalog, 'nada')).toBeNull();
    expect(findBlock(catalog, 'anatomia', 'torax')?.block.id).toBe(B1);
    expect(findBlock(catalog, 'anatomia', 'torax')?.subject.slug).toBe('anatomia');
    expect(findBlock(catalog, 'bioquimica', 'torax')).toBeNull();
    expect(findBlock(catalog, 'nada', 'torax')).toBeNull();
    const found = findLesson(catalog, L2);
    expect(found?.lesson.title).toBe('Faringe');
    expect(found?.block.id).toBe(B1);
    expect(found?.subject.id).toBe(S1);
    expect(findLesson(catalog, U(9))).toBeNull();
  });
});
