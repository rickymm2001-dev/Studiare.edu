import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  acceptOf,
  lessonVideoLimits,
  sizeLabel,
  typesLabel,
  videoFileProblem,
} from './videoLimits';

const LIMITS = { maxBytes: 100, extensions: ['mp4', 'mov', 'mkv'] };
const cloudWith = (result: unknown) =>
  ({ rpc: vi.fn(() => Promise.resolve(result)) }) as unknown as Pick<SupabaseClient, 'rpc'>;

describe('el tope y los tipos de video', () => {
  it('se leen de la base, y sin ellos o mal formados queda en null', async () => {
    expect(await lessonVideoLimits(cloudWith({ data: LIMITS, error: null }))).toEqual(LIMITS);
    for (const result of [
      { data: null, error: { code: 'PGRST202' } },
      { data: { maxBytes: 0, extensions: ['mp4'] }, error: null },
      { data: { maxBytes: 5, extensions: ['.mp4'] }, error: null },
    ]) {
      expect(await lessonVideoLimits(cloudWith(result))).toBeNull();
    }
  });

  it('revisa la terminación, sin importar mayúsculas, y el tamaño', () => {
    expect(videoFileProblem({ name: 'Clase 1.MP4', size: 100 }, LIMITS)).toBeNull();
    expect(videoFileProblem({ name: 'clase.mp4', size: 101 }, LIMITS)).toBe('too_large');
    expect(videoFileProblem({ name: 'clase.mp4.pdf', size: 1 }, LIMITS)).toBe('type');
    expect(videoFileProblem({ name: 'clase', size: 1 }, LIMITS)).toBe('type');
  });

  it('los dice como una persona', () => {
    expect(acceptOf(LIMITS)).toBe('.mp4,.mov,.mkv');
    expect(acceptOf(null)).toBe('video/*');
    expect(sizeLabel(10 * 1024 ** 3)).toBe('10 GB');
    expect(sizeLabel(1.26 * 1024 ** 3)).toBe('1.3 GB');
    expect(sizeLabel(512 * 1024 ** 2)).toBe('512 MB');
    // Uno chico se redondea a 1 MB, pero uno vacío no, para que se note que no trae nada
    expect(sizeLabel(10)).toBe('1 MB');
    expect(sizeLabel(0)).toBe('0 MB');
    expect(typesLabel(LIMITS)).toBe('MP4, MOV y MKV');
  });
});
