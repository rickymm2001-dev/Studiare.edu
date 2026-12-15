// Rutas del carril Dinero. Compra, devoluciones y planes (bloques B). F0 lo deja vacío y registrado en router.tsx, para que los bloques de
// este carril agreguen aquí sus pantallas, con carga diferida, y no toquen router.tsx. Las rutas cuelgan del
// marco de la app (AppShell). Cada ruta nueva lleva su prueba
import { redirect, replace, type RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { screenPath } from '../screens';

const { paths } = commerceLaneText;

/**
 * Las pantallas del ENARM que un alumno pudo guardar o traer de un correo. En pregrado no existen y llevan a lo suyo, la
 * suscripción a Mis compras y la encuesta a Inicio
 */
const enarmScreens: RouteObject[] = [
  { path: screenPath('subscription'), loader: () => replace(shellNavText.paths.purchases) },
  { path: screenPath('survey'), loader: () => replace(screenPath('home')) },
];

export const commerceRoutes: RouteObject[] = [
  ...(isPregradoBuild() ? enarmScreens : []),
  // B2. Devoluciones de cursos. Ahora viven en el panel Ventas de Administración. La ruta vieja redirige para que los
  // enlaces guardados sigan sirviendo
  {
    path: paths.adminRefunds,
    loader: () => redirect(panelsNav.paths.adminSales),
  },
  // El carrito con cupones (/carrito). Se ve sin sesión y pide entrar para pagar. Con la bandera courseCart apagada lleva al
  // catálogo. Su dirección está también en PUBLIC_LANE_PATHS (screens.ts)
  {
    path: shellNavText.paths.cart,
    lazy: async () => ({
      Component: (await import('@/features/cart/CartScreen')).CartScreen,
    }),
  },
  // Mis compras (/cuenta/compras). Cuelga del menú de la cuenta, con sesión
  {
    path: shellNavText.paths.purchases,
    lazy: async () => ({
      Component: (await import('@/features/store/MyPurchasesScreen')).MyPurchasesScreen,
    }),
  },
  // B1. A donde regresa Stripe después de pagar. Pregunta la orden hasta que se cierra
  {
    path: paths.purchaseResult,
    lazy: async () => ({
      Component: (await import('@/features/purchase/PurchaseResultScreen')).PurchaseResultScreen,
    }),
  },
  // B1. La compra con datos de demostración, para verla en pantalla. No se publica en producción
  ...(import.meta.env.PROD
    ? []
    : [
        {
          path: paths.purchaseDemo,
          lazy: async () => ({
            Component: (await import('@/features/purchase/PurchaseDemoScreen')).PurchaseDemoScreen,
          }),
        } satisfies RouteObject,
      ]),
];
