// Lo que espera a alguien en Administración. Las cuentas salen de lo mismo que leen los paneles, y una lectura caída no se
// lleva a las demás. Todos los datos son de prueba
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { approvalApi } from '@/data/admin/approval/api';
import { courseAdminApi } from '@/data/admin/courses/api';
import { loadMoneyIncidents, loadRefundQueue } from '@/data/admin/courseRefundsAdmin';
import { loadFailedEmails } from '@/data/admin/failedEmails';
import { directoryApi } from '@/data/admin/people/api';
import { listInvoiceRequests } from '@/data/cloud/adminBilling';
import type * as Flags from '@/config/featureFlags';
import { alumniReviewsApi } from '@/data/alumniReviews/api';
import { loadAttention, NO_ATTENTION } from './attention';

const holder = vi.hoisted((): { cloud: unknown; alumni: boolean } => ({
  cloud: null,
  alumni: false,
}));
vi.mock('@/config/featureFlags', async (importOriginal) => {
  const actual = await importOriginal<typeof Flags>();
  return {
    ...actual,
    isFeatureEnabled: (flag: Flags.FeatureFlag) =>
      flag === 'alumniReviews' ? holder.alumni : actual.isFeatureEnabled(flag),
  };
});
vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve(holder.cloud) };
});
vi.mock('@/data/admin/courseRefundsAdmin', () => ({
  loadRefundQueue: vi.fn(),
  loadMoneyIncidents: vi.fn(),
}));
vi.mock('@/data/admin/failedEmails', () => ({ loadFailedEmails: vi.fn() }));
vi.mock('@/data/cloud/adminBilling', () => ({ listInvoiceRequests: vi.fn() }));

const refunds = vi.mocked(loadRefundQueue);
const incidents = vi.mocked(loadMoneyIncidents);
const invoices = vi.mocked(listInvoiceRequests);
const emails = vi.mocked(loadFailedEmails);
const alerts = () => vi.spyOn(courseAdminApi, 'listAlerts');
// Los espías se quitan solos entre prueba y prueba, así que cada una pone los suyos
const approvals = () => vi.spyOn(approvalApi, 'pendingCount');
const people = () => vi.spyOn(directoryApi, 'counts');
const toReview = (profilesToReview: number) => ({
  ok: true as const,
  value: { activeStudents: 20, activeInstructors: 2, profilesToReview },
});

/** Un renglón de prueba por cada estado de devolución, de 10 pesos cada uno */
const queue = (...statuses: string[]) =>
  ({
    ok: true,
    value: statuses.map((status) => ({ status, chargedMxn: 10 })),
  }) as unknown as Awaited<ReturnType<typeof loadRefundQueue>>;
/** Un cobro por cada monto, en centavos */
const charges = (...cents: (number | null)[]) =>
  ({ ok: true, value: cents.map((amountCents) => ({ amountCents })) }) as unknown as Awaited<
    ReturnType<typeof loadMoneyIncidents>
  >;
const pendingInvoices = (n: number) =>
  ({
    ok: true,
    value: { requests: Array.from({ length: n }, () => ({})), total: n },
  }) as unknown as Awaited<ReturnType<typeof listInvoiceRequests>>;

/** Sin nada que atender y con los 20 alumnos activos que vienen en la misma lectura que los perfiles */
const QUIET = { ...NO_ATTENTION, activeStudents: 20 };

/** Correos fallidos de prueba, unos que ya gastaron sus intentos y otros que todavía vuelven a salir */
const failed = (...exhausted: boolean[]) =>
  ({
    ok: true,
    rows: exhausted.map((value) => ({ exhausted: value })),
    total: exhausted.length,
  }) as unknown as Awaited<ReturnType<typeof loadFailedEmails>>;

beforeEach(() => {
  holder.cloud = { rpc: vi.fn() };
  holder.alumni = false;
  refunds.mockResolvedValue(queue());
  incidents.mockResolvedValue(charges());
  invoices.mockResolvedValue(pendingInvoices(0));
  emails.mockResolvedValue(failed());
  approvals().mockResolvedValue({ ok: true, value: { lessons: 0, subjects: 0 } });
  people().mockResolvedValue(toReview(0));
});

describe('loadAttention', () => {
  it('cuenta las clases y los perfiles por aprobar, las devoluciones sin terminar, los cobros por revisar, las facturas pendientes y los avisos abiertos', async () => {
    approvals().mockResolvedValue({ ok: true, value: { lessons: 5, subjects: 2 } });
    people().mockResolvedValue(toReview(1));
    refunds.mockResolvedValue(
      queue('requested', 'approved', 'refunding', 'refunded', 'rejected', 'canceled'),
    );
    incidents.mockResolvedValue(charges(5_050, 100));
    invoices.mockResolvedValue(pendingInvoices(1));
    // Solo los que ya no salen solos
    emails.mockResolvedValue(failed(true, false, true));
    // El total de los avisos, no los que caben en la primera página
    const list = alerts().mockResolvedValue({ ok: true, value: { rows: [], total: 40 } });
    expect(await loadAttention()).toEqual({
      approvals: 5,
      profiles: 1,
      refunds: 3,
      refundsToPay: 2,
      charges: 2,
      amounts: { refundsToResolve: 10, refundsToPay: 20, charges: 51.5 },
      invoices: 1,
      emails: 2,
      alerts: 40,
      activeStudents: 20,
    });
    expect(invoices).toHaveBeenCalledWith(holder.cloud, { status: 'pending' });
    expect(list).toHaveBeenCalledWith({ includeResolved: false, page: 0 });
  });

  it('dice de qué son los avisos más nuevos, hasta tres', async () => {
    const rows = ['course_refund_failed', 'b', 'c', 'd'].map((kind) => ({ kind }));
    alerts().mockResolvedValue({ ok: true, value: { rows, total: 9 } } as unknown as Awaited<
      ReturnType<typeof courseAdminApi.listAlerts>
    >);
    expect(await loadAttention()).toEqual({
      ...QUIET,
      alerts: 9,
      alertKinds: ['course_refund_failed', 'b', 'c'],
    });
  });

  it('si a un cobro le falta su monto no da una suma corta', async () => {
    alerts().mockResolvedValue({ ok: true, value: { rows: [], total: 0 } });
    incidents.mockResolvedValue(charges(5_000, null));
    expect(await loadAttention()).toEqual({ ...QUIET, charges: 2 });
  });

  it('las reseñas de exalumnos solo se piden con su bandera', async () => {
    alerts().mockResolvedValue({ ok: true, value: { rows: [], total: 0 } });
    const list = vi
      .spyOn(alumniReviewsApi, 'adminList')
      .mockResolvedValue({ ok: true, value: { rows: [], total: 3 } });
    expect(await loadAttention()).toEqual(QUIET);
    expect(list).not.toHaveBeenCalled();
    holder.alumni = true;
    expect(await loadAttention()).toEqual({ ...QUIET, alumniReviews: 3 });
    expect(list).toHaveBeenCalledWith('pending', 0);
    list.mockRejectedValue(new Error('sin red'));
    expect(await loadAttention()).toEqual({ ...QUIET, incomplete: true });
  });

  it('sin la lista de correos en el servidor no dice que faltó revisar, y si falla sí', async () => {
    alerts().mockResolvedValue({ ok: true, value: { rows: [], total: 0 } });
    emails.mockResolvedValue({ ok: false, reason: 'unavailable' });
    expect(await loadAttention()).toEqual(QUIET);
    alerts().mockResolvedValue({ ok: true, value: { rows: [], total: 0 } });
    emails.mockResolvedValue({ ok: false, reason: 'failed' });
    expect(await loadAttention()).toMatchObject({ emails: 0, incomplete: true });
  });

  it('una lectura que responde con falla o que se cae cuenta cero y no estorba a las demás', async () => {
    refunds.mockRejectedValue(new Error('sin red'));
    incidents.mockResolvedValue({ ok: false, reason: 'forbidden' });
    invoices.mockResolvedValue({ ok: false, reason: 'network' });
    alerts().mockResolvedValue({ ok: true, value: { rows: [], total: 4 } });
    approvals().mockResolvedValue({ ok: false, reason: 'network' });
    people().mockResolvedValue({ ok: false, reason: 'network' });
    expect(await loadAttention()).toEqual({
      ...NO_ATTENTION,
      alerts: 4,
      incomplete: true,
    });
  });

  it('sin la nube no pide nada', async () => {
    holder.cloud = null;
    const list = alerts();
    expect(await loadAttention()).toEqual(NO_ATTENTION);
    expect(refunds).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
  });
});
