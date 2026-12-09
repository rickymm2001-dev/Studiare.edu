// La ruta del carril Migración (M3). Crear contraseña carga su pantalla y es pública
import { describe, expect, it } from 'vitest';
import { isPublicScreenPath, PUBLIC_LANE_PATHS } from '../screens';
import { CREATE_PASSWORD_PATH, migrationRoutes } from './migration';

describe('rutas del carril de migración', () => {
  it('registra Crear contraseña con carga diferida', async () => {
    expect(migrationRoutes.map((route) => route.path)).toEqual(['/bienvenida/crear-contrasena']);
    const route = migrationRoutes[0];
    const loaded = await (route?.lazy as () => Promise<{ Component: { name: string } }>)();
    expect(loaded.Component.name).toBe('CreatePasswordScreen');
  }, 30_000);

  it('es pública, para abrirla sin sesión y sin la compuerta de acceso', () => {
    expect(PUBLIC_LANE_PATHS).toContain(CREATE_PASSWORD_PATH);
    expect(isPublicScreenPath(CREATE_PASSWORD_PATH)).toBe(true);
    // La bienvenida de siempre no se vuelve pública por tener el mismo prefijo
    expect(isPublicScreenPath('/bienvenida')).toBe(false);
  });
});
