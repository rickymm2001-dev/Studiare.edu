// Lo que el marco de Administración ya leyó y usan sus apartados de Inicio y de Avisos. Lo que espera a alguien, cómo va
// cada apartado y cuándo volver a leer
import { createContext, use } from 'react';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import type { PanelStatus } from '@/features/shared/panels/panelStatus';
import type { Attention } from '../attention';
import { adminHomeReaders, type AdminHomeReaders } from './homeData';

export interface AdminHome {
  /** null mientras se cuenta */
  attention: Attention | null;
  lines: Readonly<Record<string, PanelStatus | null>>;
  /** Cómo van los precios de los cursos. En lines van junto con las clases por aprobar. Sin dato sigue en camino */
  prices?: PanelStatus | null | undefined;
  /** Cambia cada vez que algo se resolvió en un apartado */
  version: number;
  recount: () => void;
  sales: SalesInsightsApi;
  readers: AdminHomeReaders;
}

export const AdminHomeContext = createContext<AdminHome>({
  attention: null,
  lines: {},
  version: 0,
  recount: () => undefined,
  sales: salesInsightsApi,
  readers: adminHomeReaders,
});

export const useAdminHome = (): AdminHome => use(AdminHomeContext);
