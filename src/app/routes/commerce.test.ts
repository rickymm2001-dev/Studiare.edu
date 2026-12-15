// Las direcciones viejas del carril Dinero. La de devoluciones del administrador y las dos pantallas del ENARM que un
// alumno pudo guardar o traer de un correo, la suscripción y la encuesta, que en pregrado llevan a lo suyo
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { screenPath } from '../screens';
import { commerceRoutes } from './commerce';

const go = async (to: string) => {
  // Los destinos que no son del carril son rutas vacías, solo importa a dónde llega la redirección
  const router = createMemoryRouter(
    [...commerceRoutes, { path: '/inicio-de-la-prueba' }, { path: '/' }, { path: '/admin' }],
    { initialEntries: ['/inicio-de-la-prueba'] },
  );
  await router.navigate(to);
  const { pathname, search, hash } = router.state.location;
  return `${pathname}${search}${hash}`;
};

describe('rutas del carril Dinero', () => {
  it('la ruta vieja de devoluciones lleva al panel Ventas de Administración', async () => {
    expect(await go(commerceLaneText.paths.adminRefunds)).toBe(panelsNav.paths.adminSales);
  });

  it.each([
    ['la suscripción del ENARM', screenPath('subscription')],
    ['la suscripción con un plan elegido', `${screenPath('subscription')}?plan=mensual`],
  ])(
    '%s lleva a Mis compras, sin arrastrar lo que traía',
    async (_label, from) => {
      expect(await go(from)).toBe(shellNavText.paths.purchases);
    },
    30_000,
  );

  it('la encuesta lleva a Inicio', async () => {
    expect(await go(screenPath('survey'))).toBe(screenPath('home'));
  });
});
