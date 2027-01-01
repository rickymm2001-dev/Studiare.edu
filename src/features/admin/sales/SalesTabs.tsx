// Ventas de Administración, con sus pestañas. Lo de las compras y Pagos, que es lo que se le paga a instructores y
// promotores. Cuáles salen y con qué nombre lo dice panelMap.ts. Cada una baja al abrirse
import { lazy } from 'react';
import { SectionTabs } from '@/features/shared/panels/SectionTabs';
import { panelsNav } from '@/i18n/lanes/panelsNav';

const tabs = panelsNav.adminTabs.sales;

const SalesPanel = lazy(async () => ({ default: (await import('../SalesPanel')).SalesPanel }));
const PaymentsTab = lazy(async () => ({
  default: (await import('../payments/PaymentsTab')).PaymentsTab,
}));

const SCREENS = { [tabs.orders]: SalesPanel, [tabs.payments]: PaymentsTab };

export function SalesTabs() {
  return <SectionTabs screens={SCREENS} />;
}
