import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { downloadLessonFile, loadLessonMaterials } from './lessonMaterials';

const LESSON = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const ITEM = {
  id: '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f',
  kind: 'pdf',
  part: 1,
  title: 'Apuntes',
  path: 'tema1/apuntes.pdf',
};

const rpcCloud = (result: { data?: unknown; error?: unknown } | Error) => {
  const rpc = vi.fn(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
};

describe('loadLessonMaterials', () => {
  it('pide la clase y devuelve los materiales', async () => {
    const { cloud, rpc } = rpcCloud({ data: { ok: true, items: [ITEM] }, error: null });
    const result = await loadLessonMaterials(cloud, LESSON);
    expect(result).toEqual({ ok: true, items: [ITEM] });
    expect(rpc).toHaveBeenCalledWith('lesson_materials', { p_lesson: LESSON });
  });

  it('una clase sin materiales da una lista vacía', async () => {
    const { cloud } = rpcCloud({ data: { ok: true, items: [] }, error: null });
    expect(await loadLessonMaterials(cloud, LESSON)).toEqual({ ok: true, items: [] });
  });

  it('entiende las razones de la función', async () => {
    for (const reason of ['no_access', 'device'] as const) {
      const { cloud } = rpcCloud({ data: { ok: false, reason }, error: null });
      expect(await loadLessonMaterials(cloud, LESSON)).toEqual({ ok: false, reason });
    }
  });

  it('un error de sesión es unauthorized, también el 42501', async () => {
    expect(await loadLessonMaterials(rpcCloud({ error: { code: '42501' } }).cloud, LESSON)).toEqual(
      {
        ok: false,
        reason: 'unauthorized',
      },
    );
    expect(await loadLessonMaterials(rpcCloud({ error: { code: '28000' } }).cloud, LESSON)).toEqual(
      {
        ok: false,
        reason: 'unauthorized',
      },
    );
  });

  it('rechaza una respuesta rara, una ruta que sube de carpeta o un video', async () => {
    for (const data of [
      null,
      { ok: true },
      { ok: true, items: [{ ...ITEM, path: '../otra/cosa.pdf' }] },
      { ok: true, items: [{ ...ITEM, kind: 'video' }] },
      { ok: false, reason: 'otra' },
    ]) {
      expect(await loadLessonMaterials(rpcCloud({ data, error: null }).cloud, LESSON)).toEqual({
        ok: false,
        reason: 'failed',
      });
    }
  });

  it('nunca lanza', async () => {
    expect(await loadLessonMaterials(rpcCloud(new Error('red')).cloud, LESSON)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

const storageCloud = (result: { data: Blob | null; error: unknown } | Error) => {
  const download = vi.fn(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  const from = vi.fn(() => ({ download }));
  return { cloud: { storage: { from } } as unknown as SupabaseClient, from, download };
};

describe('downloadLessonFile', () => {
  it('baja el objeto del bucket privado con la ruta dada', async () => {
    const blob = new Blob(['pdf']);
    const { cloud, from, download } = storageCloud({ data: blob, error: null });
    expect(await downloadLessonFile(cloud, 'tema1/apuntes.pdf')).toEqual({ ok: true, blob });
    expect(from).toHaveBeenCalledWith('lesson-files');
    expect(download).toHaveBeenCalledWith('tema1/apuntes.pdf');
  });

  it('un objeto que la política no deja leer es no_access', async () => {
    const { cloud } = storageCloud({
      data: null,
      error: { statusCode: '404', message: 'Object not found' },
    });
    expect(await downloadLessonFile(cloud, 'tema1/apuntes.pdf')).toEqual({
      ok: false,
      reason: 'no_access',
    });
  });

  it('sin sesión es unauthorized y otro error es failed', async () => {
    expect(
      await downloadLessonFile(storageCloud({ data: null, error: { status: 401 } }).cloud, 'a.pdf'),
    ).toEqual({ ok: false, reason: 'unauthorized' });
    expect(
      await downloadLessonFile(storageCloud({ data: null, error: { status: 500 } }).cloud, 'a.pdf'),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(await downloadLessonFile(storageCloud(new Error('red')).cloud, 'a.pdf')).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('no pide una ruta que sube de carpeta', async () => {
    const { cloud, download } = storageCloud({ data: new Blob([]), error: null });
    expect(await downloadLessonFile(cloud, '../secreto.pdf')).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(download).not.toHaveBeenCalled();
  });
});
