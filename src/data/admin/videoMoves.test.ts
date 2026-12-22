import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { listVideoMoves } from './videoMoves';

const ROW = {
  job_id: null,
  lesson_id: 'L1',
  subject_title: 'Anatomía',
  block_title: 'Tórax',
  lesson_title: 'Corazón',
  lesson_status: 'published',
  part: 1,
  duration_seconds: 600,
  source: 'youtube',
  job_status: null,
  expected_seconds: null,
  measured_seconds: null,
  can_restore: false,
  can_youtube: false,
  lesson_seconds: 620,
};
const cloudWith = (reply: unknown) =>
  ({ rpc: vi.fn(() => Promise.resolve(reply)) }) as unknown as Pick<SupabaseClient, 'rpc'>;

describe('listVideoMoves', () => {
  it('traduce la lista', async () => {
    expect(await listVideoMoves(cloudWith({ data: [ROW], error: null }))).toEqual({
      ok: true,
      value: [
        {
          jobId: null,
          lessonId: 'L1',
          part: 1,
          subjectTitle: 'Anatomía',
          blockTitle: 'Tórax',
          lessonTitle: 'Corazón',
          published: true,
          durationSeconds: 600,
          source: 'youtube',
          job: null,
          expectedSeconds: null,
          measuredSeconds: null,
          canRestore: false,
          canYoutube: false,
          lessonSeconds: 620,
        },
      ],
    });
  });

  it('dice si falta la migración, si no es admin o si la respuesta no es la esperada', async () => {
    const reason = async (reply: unknown) => {
      const result = await listVideoMoves(cloudWith(reply));
      return result.ok ? 'ok' : result.reason;
    };
    expect(await reason({ data: null, error: { code: 'PGRST202' } })).toBe('unavailable');
    expect(await reason({ data: null, error: { code: '42501' } })).toBe('forbidden');
    expect(await reason({ data: [{ ...ROW, source: 'otro' }], error: null })).toBe('failed');
  });
});
