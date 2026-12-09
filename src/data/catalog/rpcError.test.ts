import { describe, expect, it } from 'vitest';
import { classifySessionError } from './rpcError';

describe('classifySessionError', () => {
  it('28000 y un token rechazado son sin sesión', () => {
    expect(classifySessionError({ code: '28000' })).toBe('unauthorized');
    expect(classifySessionError({ status: 401 })).toBe('unauthorized');
    expect(classifySessionError({ code: 'PGRST301' })).toBe('unauthorized');
  });
  it('42501 es otro dispositivo', () => {
    expect(classifySessionError({ code: '42501' })).toBe('device');
  });
  it('lo demás es un fallo', () => {
    expect(classifySessionError({ code: '57014' })).toBe('failed');
    expect(classifySessionError(null)).toBe('failed');
    expect(classifySessionError('x')).toBe('failed');
  });
});
