// Lo que el marco de Administración ya leyó y usan sus apartados de Inicio y de Avisos. Lo que espera a alguien, cómo va
// cada apartado y cuándo volver a leer
import { createContext, use } from 'react';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import type { PanelSection } from '@/features/shared/panels/panelSections';
import type { PanelStatus } from '@/features/shared/panels/panelStatus';
import type { Attention } from '../attention';
import { adminHomeReaders, type AdminHomeReaders } from './homeData';

export interface AdminHome {
  /** null mientras se cuenta */
  attention: Attention | null;
  lines: Readonly<Record<string, PanelStatus | null>>;
  /** Cambia cada vez que algo se resolvió en un apartado */
  version: number;
  recount: () => void;
  sections: readonly PanelSection[];
  sales: SalesInsightsApi;
  readers: AdminHomeReaders;
}

export const AdminHomeContext = createContext<AdminHome>({
  attention: null,
  lines: {},
  version: 0,
  recount: () => undefined,
  sections: [],
  sales: salesInsightsApi,
  readers: adminHomeReaders,
});

export const useAdminHome = (): AdminHome => use(AdminHomeContext);
