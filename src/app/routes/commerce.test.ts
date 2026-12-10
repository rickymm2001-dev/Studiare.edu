import { describe, expect, it } from 'vitest';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { commerceRoutes } from './commerce';

describe('rutas del carril Dinero', () => {
  it('la ruta vieja de devoluciones redirige a la pestaña de Cursos', async () => {
    const route = commerceRoutes.find(
      (candidate) => candidate.path === commerceLaneText.paths.adminRefunds,
    );
    expect(route).toBeDefined();
    const response = await (route?.loader as () => Response | Promise<Response>)();
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(panelsLaneText.paths.courseAdminRefunds);
  });
});
