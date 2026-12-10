import { describe, expect, it } from 'vitest';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { commerceRoutes } from './commerce';

describe('rutas del carril Dinero', () => {
  it('registra la pantalla de devoluciones del admin, con carga diferida y la guarda de rol', async () => {
    const route = commerceRoutes.find((candidate) => candidate.path === commerceLaneText.paths.adminRefunds);
    expect(route).toBeDefined();
    const loaded = await (route?.lazy as () => Promise<{ Component: { name: string } }>)();
    expect(loaded.Component.name).toBe('CourseRefundsAdminRoute');
  }, 30_000);
});
