// Rutas del carril Dinero. Compra, devoluciones y planes (bloques B). F0 lo deja vacío y registrado en router.tsx, para que los bloques de
// este carril agreguen aquí sus pantallas, con carga diferida, y no toquen router.tsx. Las rutas cuelgan del
// marco de la app (AppShell). Cada ruta nueva lleva su prueba
import type { RouteObject } from 'react-router';
import { commerceLaneText } from '@/i18n/lanes/commerce';

const { paths } = commerceLaneText;

export const commerceRoutes: RouteObject[] = [
  // B2. Devoluciones de cursos. Solo admin y dueño, igual que el área de administración
  {
    path: paths.adminRefunds,
    lazy: async () => ({
      Component: (await import('@/features/admin/CourseRefundsAdminScreen')).CourseRefundsAdminRoute,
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
