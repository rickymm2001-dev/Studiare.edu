// Cómo va cada panel de Administración, para leerlo sin abrirlo. Lo que falta de precio sale con la misma cuenta que usa
// el panel, sobre lo que ve el alumno, sin bajar cada curso por separado. Ventas y Avisos no están aquí, los cuenta
// attention.ts
import { courseAdminApi } from '@/data/admin/courses/api';
import { formatMxn } from '@/data/admin/courses/money';
import { commissionsApi } from '@/data/admin/commissions/api';
import { directoryApi } from '@/data/admin/people/api';
import { loadStoreCatalog } from '@/data/catalog/storeCatalog';
import { loadCloud } from '@/data/cloud/client';
import { waitlistAdminApi } from '@/data/waitlist/api';
import type { PanelStatus, StatusReaders } from '@/features/shared/panels/panelStatus';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { buildSheet, courseStatuses, overallStatus } from './prices/pricesModel';

const text = boardsText.admin.status;
const ids = panelsNav.adminPanels;

async function prices(): Promise<PanelStatus | null> {
  const cloud = await loadCloud();
  if (!cloud) return null;
  const [store, products] = await Promise.all([
    loadStoreCatalog(cloud),
    courseAdminApi.listProducts(),
  ]);
  if (!store.ok || !products.ok) return null;
  const sheets = store.catalog.subjects.map((subject) =>
    buildSheet(
      subject,
      subject.blocks,
      new Map(subject.blocks.map((block) => [block.id, block.lessons])),
      products.value,
    ),
  );
  if (sheets.length === 0) return { status: text.noCourses };
  const { missing, courses } = overallStatus(courseStatuses(sheets));
  return missing > 0
    ? { status: text.missingPrices(missing, courses), alert: true }
    : { status: text.allPriced };
}

async function promoters(): Promise<PanelStatus | null> {
  const list = await commissionsApi.listBalances();
  if (!list.ok) return null;
  if (list.value.length === 0) return { status: text.noPromoters };
  // El saldo ya resta lo pagado y las reversas. Lo disponible es todo lo ganado, aunque ya se le haya pagado
  const due = list.value.filter((row) => row.balanceMxn > 0);
  const total = due.reduce((sum, row) => sum + row.balanceMxn, 0);
  return {
    status: due.length > 0 ? text.toPay(formatMxn(total), due.length) : text.nothingToPay,
  };
}

async function waitlist(): Promise<PanelStatus | null> {
  const counts = await waitlistAdminApi.counts(null);
  return counts.ok ? { status: text.registered(counts.value.total) } : null;
}

async function people(): Promise<PanelStatus | null> {
  const counts = await directoryApi.counts();
  return counts.ok
    ? { status: text.people(counts.value.activeStudents, counts.value.activeInstructors) }
    : null;
}

export const adminStatus: StatusReaders = {
  [ids.courses]: prices,
  [ids.commissions]: promoters,
  [ids.waitlist]: waitlist,
  [ids.people]: people,
};
