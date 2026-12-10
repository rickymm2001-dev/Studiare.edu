// Ruta de Personas del administrador (/admin/personas). Solo existe en la construcción de pregrado. Cuelga del marco de la
// app, igual que las demás pantallas de administración de los carriles, y la guarda de rol va dentro de la pantalla
import type { RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { peopleLaneText } from '@/i18n/lanes/people';

export const peopleRoutes: RouteObject[] = isPregradoBuild()
  ? [
      {
        path: peopleLaneText.path,
        lazy: async () => ({
          Component: (await import('@/features/admin/people/PeopleScreen')).PeopleRoute,
        }),
      },
    ]
  : [];
