// Rutas del carril Dinero. Compra, devoluciones y planes (bloques B). F0 lo deja vacío y registrado en router.tsx, para que los bloques de
// este carril agreguen aquí sus pantallas, con carga diferida, y no toquen router.tsx. Las rutas cuelgan del
// marco de la app (AppShell). Cada ruta nueva lleva su prueba
import { redirect, type RouteObject } from 'react-router';
import { cartLaneText } from '@/i18n/lanes/cart';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { shellNavText } from '@/i18n/lanes/shellNav';

const { paths } = commerceLaneText;

export const commerceRoutes: RouteObject[] = [
  // B2. Devoluciones de cursos. Ahora es una pestaña de Cursos (/admin/cursos/devoluciones, con la guarda de rol
  // del área). La ruta vieja redirige para que los enlaces guardados sigan sirviendo
  {
    path: paths.adminRefunds,
    loader: () => redirect(panelsLaneText.paths.courseAdminRefunds),
  },
  // El carrito con cupones (/carrito). Se ve sin sesión y pide entrar para pagar. Con la bandera courseCart apagada lleva al
  // catálogo. Su dirección está también en PUBLIC_LANE_PATHS (screens.ts)
  {
    path: cartLaneText.paths.cart,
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
