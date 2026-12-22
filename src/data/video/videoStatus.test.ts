import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { lessonVideoStatus } from './videoStatus';

const PART = {
  job: 'J1',
  part: 1,
  state: 'processing',
  progress: 40,
  expectedSeconds: 600,
  measuredSeconds: null,
  canRestore: false,
  canYoutube: false,
};
const cloudWith = (result: { data?: unknown; error?: unknown }) => {
  const invoke = vi.fn(() => Promise.resolve(result));
  return { invoke, cloud: { functions: { invoke } } as unknown as SupabaseClient };
};
const failing = (body: string, status: number) =>
  cloudWith({ error: { context: new Response(body, { status }) } }).cloud;

describe('lessonVideoStatus', () => {
  it('pregunta y devuelve en qué va cada parte', async () => {
    const { cloud, invoke } = cloudWith({ data: { parts: [PART], checked: true } });
    expect(await lessonVideoStatus(cloud, { lessonId: 'L' })).toEqual({
      ok: true,
      parts: [PART],
      checked: true,
    });
    expect(invoke).toHaveBeenCalledWith('lesson-video-status', {
      body: { lessonId: 'L', action: 'check' },
    });
    await lessonVideoStatus(cloud, { lessonId: 'L', action: 'restore', part: 2, job: 'J2' });
    expect(invoke).toHaveBeenLastCalledWith('lesson-video-status', {
      body: { lessonId: 'L', action: 'restore', part: 2, job: 'J2' },
    });
  });

  it('distingue la función sin publicar, lo que ya no aplica y una respuesta rara', async () => {
    expect(
      await lessonVideoStatus(failing('{"code":"NOT_FOUND"}', 404), { lessonId: 'L' }),
    ).toEqual({ ok: false, reason: 'unavailable' });
    expect(
      await lessonVideoStatus(failing('{"error":"conflict"}', 409), { lessonId: 'L' }),
    ).toEqual({ ok: false, reason: 'conflict' });
    expect(
      await lessonVideoStatus(failing('{"error":"previous_gone"}', 409), { lessonId: 'L' }),
    ).toEqual({ ok: false, reason: 'previous_gone' });
    expect(
      await lessonVideoStatus(failing('{"error":"rate_limited"}', 429), { lessonId: 'L' }),
    ).toEqual({ ok: false, reason: 'rate_limited' });
    expect(await lessonVideoStatus(failing('no', 500), { lessonId: 'L' })).toEqual({
      ok: false,
      reason: 'failed',
    });
    const odd = cloudWith({ data: { parts: [{ ...PART, state: 'otro' }], checked: true } });
    expect(await lessonVideoStatus(odd.cloud, { lessonId: 'L' })).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});
