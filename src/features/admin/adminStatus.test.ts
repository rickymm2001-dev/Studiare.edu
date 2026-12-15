// Lo que dice cada panel de Administración sin abrirlo. Cuenta sobre lo que ve el alumno y, si algo no se pudo leer, se
// calla. Todos los datos y montos son de prueba
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { commissionsApi } from '@/data/admin/commissions/api';
import { courseAdminApi } from '@/data/admin/courses/api';
import { loadStoreCatalog } from '@/data/catalog/storeCatalog';
import { readEmailDelivery } from '@/data/cloud/adminEngagement';
import { readRegistrationOpen } from '@/data/cloud/invitations';
import { waitlistAdminApi } from '@/data/waitlist/api';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { adminStatus } from './adminStatus';

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: {} }));
vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve(holder.cloud) };
});
vi.mock('@/data/catalog/storeCatalog', () => ({ loadStoreCatalog: vi.fn() }));
vi.mock('@/data/cloud/adminEngagement', () => ({ readEmailDelivery: vi.fn() }));
vi.mock('@/data/cloud/invitations', () => ({ readRegistrationOpen: vi.fn() }));

const text = boardsText.admin.status;
const ids = panelsNav.adminPanels;
const read = (id: string) => adminStatus[id]?.();

const lesson = (id: string, isFreeSample = false) => ({ id, title: id, isFreeSample });
const subject = (id: string, lessons: ReturnType<typeof lesson>[]) => ({
  id,
  title: id,
  blocks: [{ id: `${id}-u`, title: 'Unidad', lessons }],
});
const store = (...subjects: ReturnType<typeof subject>[]) => {
  vi.mocked(loadStoreCatalog).mockResolvedValue({
    ok: true,
    catalog: { subjects },
  } as unknown as Awaited<ReturnType<typeof loadStoreCatalog>>);
};
const product = (kind: 'lesson' | 'block' | 'subject', targetId: string) => ({
  productId: `p-${targetId}`,
  kind,
  plan: null,
  targetId,
  title: targetId,
  contextTitle: null,
  accessMonths: 6,
  visible: true,
  createdAt: '2027-03-10T12:00:00.000Z',
  prices: [
    {
      id: `pr-${targetId}`,
      amountMxn: 1.5,
      billing: 'one_time',
      validFrom: '2027-03-10T12:00:00.000Z',
      stripePriceId: null,
    },
  ],
});
const products = (...list: ReturnType<typeof product>[]) =>
  vi.spyOn(courseAdminApi, 'listProducts').mockResolvedValue({
    ok: true,
    value: list,
  } as unknown as Awaited<ReturnType<typeof courseAdminApi.listProducts>>);
const balances = (...amounts: number[]) =>
  vi.spyOn(commissionsApi, 'listBalances').mockResolvedValue({
    ok: true,
    value: amounts.map((availableMxn) => ({ availableMxn })),
  } as unknown as Awaited<ReturnType<typeof commissionsApi.listBalances>>);

beforeEach(() => {
  holder.cloud = {};
});

describe('Cursos y precios', () => {
  it('cuenta lo que falta de precio en lo que ve el alumno, sin las clases de muestra', async () => {
    // Al primero le faltan curso y unidad, al segundo los tres
    store(subject('a', [lesson('a1'), lesson('a2', true)]), subject('b', [lesson('b1')]));
    products(product('lesson', 'a1'));
    expect(await read(ids.courses)).toEqual({ status: text.missingPrices(5, 2), alert: true });
  });

  it('con todo puesto lo dice, sin marcarlo', async () => {
    store(subject('a', [lesson('a1')]));
    products(product('subject', 'a'), product('block', 'a-u'), product('lesson', 'a1'));
    expect(await read(ids.courses)).toEqual({ status: text.allPriced });
  });

  it('sin cursos publicados no dice que todo tiene precio', async () => {
    store();
    products();
    expect(await read(ids.courses)).toEqual({ status: text.noCourses });
  });

  it('se calla si una de las dos lecturas falló o no hay nube', async () => {
    products();
    vi.mocked(loadStoreCatalog).mockResolvedValue({ ok: false, reason: 'failed' });
    expect(await read(ids.courses)).toBeNull();
    holder.cloud = null;
    expect(await read(ids.courses)).toBeNull();
  });
});

describe('Promotores', () => {
  it('suma lo que ya se puede pagar y a cuántos, sin restar un saldo negativo', async () => {
    balances(10, 2.5, 0, -4);
    expect((await read(ids.commissions))?.status).toBe(text.toPay('$12.50', 2));
  });

  it('distingue entre no tener promotores y no deberles', async () => {
    balances();
    expect((await read(ids.commissions))?.status).toBe(text.noPromoters);
    balances(0);
    expect((await read(ids.commissions))?.status).toBe(text.nothingToPay);
  });
});

describe('Cursos próximos y Ajustes', () => {
  it('dice cuántas personas se registraron', async () => {
    const counts = vi.spyOn(waitlistAdminApi, 'counts');
    counts.mockResolvedValue({ ok: true, value: { total: 3, byInterest: {}, byStage: {} } });
    expect((await read(ids.waitlist))?.status).toBe(text.registered(3));
    counts.mockResolvedValue({ ok: false, reason: 'network' });
    expect(await read(ids.waitlist)).toBeNull();
  });

  it('dice si el registro está abierto y si los correos salen, solo si sabe las dos', async () => {
    vi.mocked(readRegistrationOpen).mockResolvedValue(true);
    vi.mocked(readEmailDelivery).mockResolvedValue({ enabled: false, paused: [] });
    expect((await read(ids.settings))?.status).toBe('Registro abierto y correos apagados');
    vi.mocked(readEmailDelivery).mockResolvedValue(null);
    expect(await read(ids.settings)).toBeNull();
  });
});

it('los textos cuentan en singular y en plural, y ninguno lleva dos puntos', () => {
  expect(text.missingPrices(1, 1)).toBe('Falta 1 precio en 1 curso');
  expect(text.missingPrices(5, 2)).toBe('Faltan 5 precios en 2 cursos');
  expect(text.registered(0)).toBe('Todavía nadie se ha registrado');
  expect(text.registered(1)).toBe('1 persona registrada');
  for (const value of Object.values(text)) {
    if (typeof value === 'string') expect(value).not.toContain(':');
  }
});
