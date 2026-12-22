import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/data/cloud/client', () => ({
  readCloudConfig: () => ({
    url: 'https://abc.supabase.co',
    publicKey: 'clave-publica-de-prueba-0000',
  }),
}));

import { downloadLessonFile, isAllowedFileUrl, loadLessonMaterials } from './lessonMaterials';

const LESSON = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const ASSET = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const ITEM = { id: ASSET, kind: 'pdf', part: 1, title: 'Apuntes' };

const rpcCloud = (result: { data?: unknown; error?: unknown } | Error) => {
  const rpc = vi.fn(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
};

describe('loadLessonMaterials', () => {
  it('pide la clase y devuelve los materiales sin ruta', async () => {
    const { cloud, rpc } = rpcCloud({
      data: { ok: true, items: [{ ...ITEM, path: 'una/ruta.pdf' }] },
      error: null,
    });
    const result = await loadLessonMaterials(cloud, LESSON);
    // Aunque el servidor mandara una ruta, el cliente no la conserva
    expect(result).toEqual({ ok: true, items: [ITEM] });
    expect(JSON.stringify(result)).not.toContain('ruta.pdf');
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
    for (const code of ['42501', '28000']) {
      expect(await loadLessonMaterials(rpcCloud({ error: { code } }).cloud, LESSON)).toEqual({
        ok: false,
        reason: 'unauthorized',
      });
    }
  });

  it('rechaza una respuesta rara o un video', async () => {
    for (const data of [
      null,
      { ok: true },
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

const SIGNED =
  'https://abc.supabase.co/storage/v1/object/sign/lesson-files/x/y.pdf?token=t&download=a.pdf';

const functionsCloud = (result: { data?: unknown; error?: unknown } | Error) => {
  const invoke = vi.fn(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  return { cloud: { functions: { invoke } } as unknown as SupabaseClient, invoke };
};

const failure = (status: number, error: string) => ({
  error: { context: new Response(JSON.stringify({ error }), { status }) },
});

describe('downloadLessonFile', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('pide la dirección a lesson-file con solo el id y baja el archivo', async () => {
    const blob = new Blob(['pdf']);
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(new Response(blob, { status: 200 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { cloud, invoke } = functionsCloud({ data: { url: SIGNED }, error: null });
    const result = await downloadLessonFile(cloud, ASSET);
    expect(invoke).toHaveBeenCalledWith('lesson-file', { body: { asset: ASSET } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(SIGNED);
    expect(result.ok).toBe(true);
    if (result.ok) expect(await result.blob.text()).toBe('pdf');
  });

  it('entiende las razones que contesta la función', async () => {
    for (const [status, code] of [
      [403, 'no_access'],
      [403, 'device'],
      [401, 'unauthorized'],
      [503, 'not_configured'],
      [429, 'rate_limited'],
    ] as const) {
      expect(await downloadLessonFile(functionsCloud(failure(status, code)).cloud, ASSET)).toEqual({
        ok: false,
        reason: code,
      });
    }
    expect(
      await downloadLessonFile(functionsCloud(failure(502, 'unavailable')).cloud, ASSET),
    ).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('no baja de una dirección que no es del proyecto ni de objetos firmados', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const url of [
      'https://malo.com/storage/v1/object/sign/lesson-files/x.pdf?token=t',
      'http://abc.supabase.co/storage/v1/object/sign/lesson-files/x.pdf?token=t',
      'https://abc.supabase.co/storage/v1/object/public/lesson-files/x.pdf',
      'https://abc.supabase.co/storage/v1/object/sign/avatars/x.jpg?token=t',
      'no es una dirección',
    ]) {
      expect(
        await downloadLessonFile(functionsCloud({ data: { url }, error: null }).cloud, ASSET),
      ).toEqual({
        ok: false,
        reason: 'failed',
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('un fallo al bajar o de red es failed y nunca lanza', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('x', { status: 403 }))),
    );
    expect(
      await downloadLessonFile(functionsCloud({ data: { url: SIGNED }, error: null }).cloud, ASSET),
    ).toEqual({
      ok: false,
      reason: 'failed',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('red'))),
    );
    expect(
      await downloadLessonFile(functionsCloud({ data: { url: SIGNED }, error: null }).cloud, ASSET),
    ).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await downloadLessonFile(functionsCloud(new Error('red')).cloud, ASSET)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('isAllowedFileUrl', () => {
  it('exige https, el mismo origen y el prefijo de objetos firmados', () => {
    expect(isAllowedFileUrl(SIGNED, 'https://abc.supabase.co')).toBe(true);
    expect(isAllowedFileUrl(SIGNED, 'https://otro.supabase.co')).toBe(false);
    expect(
      isAllowedFileUrl(
        'https://user:pw@abc.supabase.co/storage/v1/object/sign/lesson-files/x',
        'https://abc.supabase.co',
      ),
    ).toBe(false);
  });
});
