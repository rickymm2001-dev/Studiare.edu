// Rutas del carril Acceso. Registro, entrada, contraseña, dispositivos (bloques A). Registrado en router.tsx, para que los bloques de
// este carril agreguen aquí sus pantallas, con carga diferida, y no toquen router.tsx. Las rutas cuelgan del
// marco de la app (AppShell). Cada ruta nueva lleva su prueba
import type { RouteObject } from 'react-router';
import { accessLaneText } from '@/i18n/lanes/access';

const { paths } = accessLaneText;

export const accessRoutes: RouteObject[] = [
  {
    path: paths.signUp,
    lazy: async () => ({
      Component: (await import('@/features/access/SignUpScreen')).SignUpScreen,
    }),
  },
  {
    path: paths.signIn,
    lazy: async () => ({
      Component: (await import('@/features/access/SignInScreen')).SignInScreen,
    }),
  },
  {
    path: paths.forgot,
    lazy: async () => ({
      Component: (await import('@/features/access/ForgotPasswordScreen')).ForgotPasswordScreen,
    }),
  },
  {
    path: paths.changePassword,
    lazy: async () => ({
      Component: (await import('@/features/access/ChangePasswordScreen')).ChangePasswordScreen,
    }),
  },
  {
    // Solo hace algo con la bandera accountEmailChange. Apagada, la pantalla dice que todavía no está disponible
    path: paths.changeEmail,
    lazy: async () => ({
      Component: (await import('@/features/access/ChangeEmailScreen')).ChangeEmailScreen,
    }),
  },
  {
    path: paths.devices,
    lazy: async () => ({
      Component: (await import('@/features/access/DevicesScreen')).DevicesScreen,
    }),
  },
];
