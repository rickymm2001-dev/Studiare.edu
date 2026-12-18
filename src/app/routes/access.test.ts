// Rutas del carril Acceso. Cada pantalla con carga diferida y en la dirección que usan sus enlaces
import { describe, expect, it } from 'vitest';
import { accessLaneText } from '@/i18n/lanes/access';
import { accessRoutes } from './access';

describe('rutas del carril Acceso', () => {
  it('registra cada dirección del carril una sola vez y con carga diferida', () => {
    const registered = accessRoutes.map((route) => route.path);
    expect([...registered].sort()).toEqual(Object.values(accessLaneText.paths).sort());
    for (const route of accessRoutes) expect(typeof route.lazy).toBe('function');
  });

  it('Cambiar correo vive en /acceso/cambiar-correo', () => {
    expect(accessLaneText.paths.changeEmail).toBe('/acceso/cambiar-correo');
  });
});
