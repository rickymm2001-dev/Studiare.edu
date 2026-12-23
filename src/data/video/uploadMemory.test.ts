// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  UPLOAD_KEY_PREFIX,
  forgetUpload,
  isSameFile,
  keepUpload,
  readKeptUpload,
  type KeptUpload,
} from './uploadMemory';

const KEPT: KeptUpload = {
  job: 'J',
  uploadUrl: 'https://video.bunnycdn.com/tusupload/abc',
  name: 'clase.mp4',
  size: 20,
  lastModified: 5,
  sent: 8,
  expiresAt: '2027-01-11T18:00:00.000Z',
};
const NOW = Date.parse('2027-01-11T12:00:00.000Z');

describe('lo que se recuerda de una subida', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('se guarda por clase y parte, y se olvida', () => {
    keepUpload('L', 1, KEPT);
    expect(readKeptUpload('L', 1, NOW)).toEqual(KEPT);
    expect(readKeptUpload('L', 2, NOW)).toBeNull();
    forgetUpload('L', 1);
    expect(readKeptUpload('L', 1, NOW)).toBeNull();
  });

  it('vencida o rota vale como si no hubiera, y se borra', () => {
    keepUpload('L', 1, KEPT);
    expect(readKeptUpload('L', 1, NOW + 7 * 3_600_000)).toBeNull();
    expect(localStorage).toHaveLength(0);
    for (const broken of ['{', '{}', JSON.stringify({ ...KEPT, uploadUrl: 'x' })]) {
      localStorage.setItem(`${UPLOAD_KEY_PREFIX}L.1`, broken);
      expect(readKeptUpload('L', 1, NOW)).toBeNull();
    }
    expect(localStorage).toHaveLength(0);
  });

  it('solo el mismo archivo la puede seguir', () => {
    expect(isSameFile(KEPT, { name: 'clase.mp4', size: 20, lastModified: 5 })).toBe(true);
    expect(isSameFile(KEPT, { name: 'clase.mp4', size: 21, lastModified: 5 })).toBe(false);
    expect(isSameFile(KEPT, { name: 'clase.mp4', size: 20, lastModified: 6 })).toBe(false);
  });
});
