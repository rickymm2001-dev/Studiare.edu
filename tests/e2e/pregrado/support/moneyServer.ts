// Servidor simulado de lo que tiene que ver con dinero en el panel del admin. Ventas y regalía de la plataforma, cupones,
// comisiones y próximos cursos. Contesta solo esas funciones y deja pasar todo lo demás al servidor de cursos
// (route.fallback). Guarda su estado en memoria, así lo que la pantalla crea o cambia se ve al volver a pedir la lista.
// Las personas, los cursos, los montos y los porcentajes son inventados y llevan etiqueta de prueba. Las cuentas imitan a
// las de la base (migraciones 20270111000001 a 20270111000004), que se prueban aparte en supabase/tests
import type { BrowserContext, Request } from '@playwright/test';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';

const uuid = (block: string, n: number): string =>
  `${block.padEnd(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

export interface FakeSale {
  id: string;
  /** Hace cuántos días se pagó. Con decimales para las horas */
  daysAgo: number;
  grossMxn: number;
  instructorId: string | null;
  instructorName: string | null;
  buyerId: string;
  buyerAlias: string;
  title: string;
  /** Lo que se llevó el promotor. 0 es que llegó solo */
  commissionMxn: number;
  refunded: boolean;
}

export interface FakeRoyaltyTerm {
  /** Desde hace cuántos días vale. Infinity es desde siempre */
  sinceDaysAgo: number;
  shares: { label: string; pct: number }[];
}

export interface FakeCoupon {
  id: string;
  code: string;
  kind: 'percent' | 'fixed';
  value: number;
  validFrom: string;
  validUntil: string | null;
  maxRedemptions: number | null;
  maxPerUser: number;
  scope: 'all' | 'products' | 'subjects';
  productIds: string[];
  subjectIds: string[];
  active: boolean;
  note: string | null;
  createdAt: string;
  paidUses: number;
  discountGivenMxn: number;
}

export interface FakePromoterBalance {
  id: string;
  alias: string;
  email: string;
  active: boolean;
  directPct: number;
  secondPct: number;
  /** Lo ganado que ya se puede pagar, sin descontar lo pagado */
  earnedMxn: number;
  pendingMxn: number;
  paidMxn: number;
}

export interface FakeCutLine {
  promoterId: string;
  payableMxn: number;
  paidMxn: number;
  reference: string | null;
  paidAt: string | null;
}

export interface FakeCut {
  id: string;
  /** Primer día del mes que se cierra, AAAA-MM-DD */
  month: string;
  status: 'draft' | 'closed' | 'paid' | 'abandoned';
  createdAt: string;
  closedAt: string | null;
  lines: FakeCutLine[];
}

export interface FakeUpcoming {
  id: string;
  slug: string;
  title: string;
  blurb: string;
  terms: string;
  active: boolean;
  couponCode: string | null;
  discountPct: number;
  discountDays: number;
  codeLimit: number | null;
  removed: boolean;
}

export interface FakeRegistration {
  id: string;
  slug: string;
  name: string;
  email: string;
  interest: 'thesis' | 'publish' | 'residency_cv' | 'personal' | 'other';
  stage: string | null;
  createdAt: string;
}

export interface MoneyState {
  sales: FakeSale[];
  royalty: FakeRoyaltyTerm[];
  coupons: FakeCoupon[];
  removedCoupons: string[];
  promoters: FakePromoterBalance[];
  cuts: FakeCut[];
  /** Los meses que ya terminaron y todavía no tienen corte, del más viejo al más nuevo */
  monthsToCut: string[];
  upcoming: FakeUpcoming[];
  registrations: FakeRegistration[];
}

export interface MoneyCall {
  name: string;
  args: Record<string, unknown>;
}

export interface MoneyServer {
  state: MoneyState;
  calls: MoneyCall[];
  callsTo: (name: string) => MoneyCall[];
  /** Hace que una función conteste con un error hasta que se quite con null */
  fail: (name: string, error: { code: string; message: string } | null) => void;
}

const INSTRUCTOR_A = uuid('50000001', 1);
const INSTRUCTOR_B = uuid('50000001', 2);

const sale = (n: number, patch: Partial<FakeSale> = {}): FakeSale => ({
  id: uuid('50000002', n),
  daysAgo: n,
  grossMxn: 100,
  instructorId: INSTRUCTOR_A,
  instructorName: 'Instructora de prueba',
  buyerId: uuid('50000003', n),
  buyerAlias: `Alumno de prueba ${String(n)}`,
  title: `Curso de prueba ${String(n)}`,
  commissionMxn: 0,
  refunded: false,
  ...patch,
});

/** El estado con el que empieza cada prueba. Se puede cambiar por partes al instalar el servidor */
export const seedMoney = (patch: Partial<MoneyState> = {}): MoneyState => ({
  sales: [
    sale(1, { daysAgo: 0.02, commissionMxn: 20 }),
    sale(2, { daysAgo: 2 }),
    sale(3, {
      daysAgo: 3,
      grossMxn: 300,
      instructorId: INSTRUCTOR_B,
      instructorName: 'Instructor de prueba',
      refunded: true,
    }),
    sale(4, {
      daysAgo: 9,
      grossMxn: 300,
      instructorId: INSTRUCTOR_B,
      instructorName: 'Instructor de prueba',
    }),
    sale(5, { daysAgo: 40, grossMxn: 50, instructorId: null, instructorName: null }),
    sale(6, { daysAgo: 70, grossMxn: 250 }),
  ],
  royalty: [
    {
      sinceDaysAgo: Infinity,
      shares: [
        { label: 'Parte A', pct: 6 },
        { label: 'Parte B', pct: 4 },
      ],
    },
  ],
  coupons: [
    {
      id: uuid('50000004', 1),
      code: 'PRUEBA10',
      kind: 'percent',
      value: 10,
      validFrom: '2026-12-01T12:00:00+00:00',
      validUntil: null,
      maxRedemptions: 100,
      maxPerUser: 1,
      scope: 'all',
      productIds: [],
      subjectIds: [],
      active: true,
      note: 'Cupón de prueba',
      createdAt: '2026-12-01T12:00:00+00:00',
      paidUses: 3,
      discountGivenMxn: 30,
    },
  ],
  removedCoupons: [],
  promoters: [
    {
      id: uuid('50000005', 1),
      alias: 'Promotora de prueba',
      email: 'promotora@prueba.invalid',
      active: true,
      directPct: 20,
      secondPct: 10,
      earnedMxn: 180,
      pendingMxn: 20,
      paidMxn: 60,
    },
    {
      id: uuid('50000005', 2),
      alias: 'Promotor de prueba sin ventas',
      email: 'promotor@prueba.invalid',
      active: true,
      directPct: 20,
      secondPct: 10,
      earnedMxn: 0,
      pendingMxn: 0,
      paidMxn: 0,
    },
  ],
  cuts: [],
  monthsToCut: ['2026-11-01'],
  upcoming: [
    {
      id: uuid('50000006', 1),
      slug: 'proximo-de-prueba',
      title: 'Próximo curso de prueba',
      blurb: 'Descripción de relleno, solo de prueba.',
      terms: 'Condiciones de prueba.',
      active: true,
      couponCode: 'PRUEBA15',
      discountPct: 15,
      discountDays: 14,
      codeLimit: 50,
      removed: false,
    },
  ],
  registrations: [
    {
      id: uuid('50000007', 1),
      slug: 'proximo-de-prueba',
      name: 'Persona de prueba 1',
      email: 'registro1@prueba.invalid',
      interest: 'thesis',
      stage: null,
      createdAt: '2026-12-14T12:00:00.000000+00:00',
    },
    {
      id: uuid('50000007', 2),
      slug: 'proximo-de-prueba',
      name: 'Persona de prueba 2',
      email: 'registro2@prueba.invalid',
      interest: 'publish',
      stage: 'internship',
      createdAt: '2026-12-14T13:00:00.000000+00:00',
    },
  ],
  ...patch,
});

/** Un rechazo de la base, con el código y el texto que ve el admin */
class Refusal extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
const invalid = (message: string): Refusal => new Refusal('22023', message);

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number | null => (typeof value === 'number' ? value : null);
const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
const cents = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;
const sum = (values: number[]): number => cents(values.reduce((total, value) => total + value, 0));

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// La hora de la plataforma es la del centro de México, seis horas menos todo el año
const ZONE = -6 * HOUR;
const local = (at: number): Date => new Date(at + ZONE);
const stamp = (here: number): string => `${new Date(here).toISOString().slice(0, 19)}-06:00`;

/** El inicio de cada periodo del rango, en milisegundos de la hora de la plataforma, y cuánto se corre el anterior */
function periods(range: string, now: number, firstSale: number) {
  const here = local(now);
  const [year, month, day] = [here.getUTCFullYear(), here.getUTCMonth(), here.getUTCDate()];
  const months = (count: number) =>
    Array.from({ length: count }, (_, i) => Date.UTC(year, month - count + 1 + i, 1));
  const days = (count: number) =>
    Array.from({ length: count }, (_, i) => Date.UTC(year, month, day - count + 1 + i));
  switch (range) {
    case '1D': {
      const hour = Date.UTC(year, month, day, here.getUTCHours());
      const starts = Array.from({ length: 24 }, (_, i) => hour - (23 - i) * HOUR);
      return { bucket: 'hour', starts, back: DAY };
    }
    case '5D':
      return { bucket: 'day', starts: days(5), back: 5 * DAY };
    case '1M': {
      const span = Math.round((Date.UTC(year, month, day) - Date.UTC(year, month - 1, day)) / DAY);
      return { bucket: 'day', starts: days(span + 1), back: span * DAY };
    }
    case '6M':
      return { bucket: 'month', starts: months(6), back: 182 * DAY };
    case 'YTD':
      return { bucket: 'month', starts: months(month + 1), back: 365 * DAY };
    case '1A':
      return { bucket: 'month', starts: months(12), back: 365 * DAY };
    case '5A':
      return { bucket: 'month', starts: months(60), back: 1826 * DAY };
    case 'MAX': {
      const first = local(firstSale);
      const span = (year - first.getUTCFullYear()) * 12 + month - first.getUTCMonth() + 1;
      return { bucket: 'month', starts: months(Math.max(span, 6)), back: null };
    }
    default:
      throw invalid('Ese rango de fechas no existe');
  }
}

/**
 * Los mismos rangos con los pasos cortos de admin_sales_series_detail (20270215000004_sales_series_detail.sql). Las orillas
 * y lo que se compara no cambian, así que el total tampoco
 */
function shortPeriods(range: string, now: number, firstSale: number) {
  const { starts, back } = periods(range, now, firstSale);
  const first = starts[0] ?? 0;
  const span = now + ZONE - first;
  const every = (bucket: string, step: number) => ({
    bucket,
    starts: Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => first + i * step),
    back,
  });
  if (range === '1D' || range === '5D' || (range === 'YTD' && span < 5 * DAY)) {
    return every('hour', HOUR);
  }
  if (['1M', '6M', 'YTD', '1A'].includes(range) || (range === 'MAX' && span <= 365 * DAY)) {
    return every('day', DAY);
  }
  if (range === '5A' || span <= 1826 * DAY) return every('week', 7 * DAY);
  return { bucket: 'month', starts, back };
}

const slugOf = (title: string): string =>
  title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'curso';

const countBy = (values: string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
};

type Handler = (args: Record<string, unknown>) => unknown;

function handlersFor(state: MoneyState): Record<string, Handler> {
  let counter = 100;
  const nextId = (block: string): string => {
    counter += 1;
    return uuid(block, counter);
  };
  const nowIso = (): string => new Date().toISOString().replace('Z', '+00:00');

  // ------------------------------------------------------------------ Ventas y regalía
  const paidAt = (row: FakeSale): number => Date.now() - row.daysAgo * DAY;
  const windowOf = (range: unknown) => {
    const now = Date.now();
    return periods(str(range), now, Math.min(now, ...state.sales.map(paidAt)));
  };
  const salesSince = (from: number, until: number): FakeSale[] =>
    state.sales.filter((row) => {
      const here = paidAt(row) + ZONE;
      return here >= from && here < until;
    });
  const inRange = (range: unknown): FakeSale[] =>
    salesSince(windowOf(range).starts[0] ?? 0, Infinity);
  const net = (row: FakeSale): number => (row.refunded ? 0 : row.grossMxn);
  // Las tasas del reporte (20270206000001_royalty_taxes.sql). Aquí nacen en 0 para que la tabla del tablero se lea
  // directo de lo vendido
  interface FakeTaxes {
    ivaPct: number;
    isrWithholdingPct: number;
    ivaWithholdingPct: number;
    since: string | null;
    changedAt: string;
    changedBy: string | null;
  }
  // Del que vale más tarde al primero, como la base. Cada venta usa la tasa del mes en que se cobró
  let taxHistory: FakeTaxes[] = [
    {
      // Dato de ejemplo, el que ya se usa de verdad. Las retenciones nacen en 0 como en la base
      ivaPct: 16,
      isrWithholdingPct: 0,
      ivaWithholdingPct: 0,
      since: null,
      changedAt: '2027-01-01T12:00:00Z',
      changedBy: null,
    },
  ];
  const taxesAt = (month: string): FakeTaxes => {
    const found = taxHistory.find((change) => change.since === null || change.since <= month);
    if (!found) throw invalid('Falta la tasa inicial de la prueba');
    return found;
  };
  const monthOf = (at: number): string => `${stamp(at + ZONE).slice(0, 7)}-01`;
  const withoutIva = (row: FakeSale): number =>
    cents(row.grossMxn / (1 + taxesAt(monthOf(paidAt(row))).ivaPct / 100));
  // Una devolución también reversa su comisión
  const baseOf = (row: FakeSale): number =>
    row.refunded ? 0 : cents(withoutIva(row) - row.commissionMxn);
  const termOf = (row: FakeSale): FakeRoyaltyTerm | undefined =>
    state.royalty
      .filter((term) => term.sinceDaysAgo >= row.daysAgo)
      .reduce<FakeRoyaltyTerm | undefined>(
        (best, term) => (best && best.sinceDaysAgo < term.sinceDaysAgo ? best : term),
        undefined,
      );
  const currentTerm = (): FakeRoyaltyTerm | undefined => state.royalty.at(-1);

  /** Lo que le toca a cada parte de un instructor, con el centavo que sobra en la última */
  const royaltyOf = (rows: FakeSale[]): { label: string; amount: number }[] => {
    const raw = new Map<string, number>();
    for (const term of state.royalty) {
      const base = sum(rows.filter((row) => termOf(row) === term).map(baseOf));
      if (base <= 0) continue;
      for (const share of term.shares) {
        raw.set(share.label, (raw.get(share.label) ?? 0) + (base * share.pct) / 100);
      }
    }
    const total = sum([...raw.values()]);
    const parts = [...raw].map(([label, value]) => ({
      label,
      amount: Math.floor((value + 1e-9) * 100) / 100,
    }));
    const last = parts.at(-1);
    if (last) last.amount = cents(total - sum(parts.slice(0, -1).map((part) => part.amount)));
    return parts;
  };
  const byInstructor = (rows: FakeSale[]): Map<string | null, FakeSale[]> => {
    const groups = new Map<string | null, FakeSale[]>();
    for (const row of rows) {
      groups.set(row.instructorId, [...(groups.get(row.instructorId) ?? []), row]);
    }
    return groups;
  };
  const pct = (part: number, total: number): number =>
    total === 0 ? 0 : Math.round((1000 * part) / total) / 10;

  // ------------------------------------------------------------------ Cupones
  const couponRow = (row: FakeCoupon) => ({
    id: row.id,
    code: row.code,
    kind: row.kind,
    percent_off: row.kind === 'percent' ? row.value : null,
    amount_off_mxn: row.kind === 'fixed' ? row.value : null,
    valid_from: row.validFrom,
    valid_until: row.validUntil,
    max_redemptions: row.maxRedemptions,
    max_per_user: row.maxPerUser,
    scope: row.scope,
    active: row.active,
    note: row.note,
    created_at: row.createdAt,
    paid_uses: row.paidUses,
    pending_uses: 0,
    over_limit_uses: 0,
    discount_given_mxn: row.discountGivenMxn,
    targets: [
      ...row.productIds.map((id) => ({ product_id: id, subject_id: null })),
      ...row.subjectIds.map((id) => ({ product_id: null, subject_id: id })),
    ],
  });
  const liveCoupon = (id: unknown): FakeCoupon => {
    const found = state.coupons.find((row) => row.id === id);
    if (!found || state.removedCoupons.includes(found.id)) throw invalid('El cupón no existe');
    return found;
  };
  const checkCoupon = (row: FakeCoupon): void => {
    if (row.value <= 0 || (row.kind === 'percent' && row.value > 100)) {
      throw invalid('El descuento no es válido');
    }
    if (row.validUntil !== null && Date.parse(row.validUntil) <= Date.parse(row.validFrom)) {
      throw invalid('El cupón termina antes de empezar');
    }
    const covered = row.scope === 'products' ? row.productIds : row.subjectIds;
    if (row.scope !== 'all' && covered.length === 0) {
      throw invalid('Lo que cubre el cupón no coincide con su alcance');
    }
  };

  // ------------------------------------------------------------------ Comisiones
  const owed = (row: FakePromoterBalance): number => cents(row.earnedMxn - row.paidMxn);
  const promoterOf = (id: unknown): FakePromoterBalance => {
    const found = state.promoters.find((row) => row.id === id);
    if (!found) throw invalid('Ese promotor no tiene saldo por pagar');
    return found;
  };
  const referenceOf = (value: unknown): string => {
    const reference = str(value).trim();
    if (reference.length < 1 || reference.length > 120) {
      throw invalid('Escribe la referencia de la transferencia, de 1 a 120 caracteres');
    }
    return reference;
  };
  const cutRow = (row: FakeCut) => ({
    id: row.id,
    month: row.month,
    cutoff_at: `${row.month}T06:00:00+00:00`,
    status: row.status,
    promoters: row.lines.length,
    payable_mxn: sum(row.lines.map((line) => line.payableMxn)),
    paid_mxn: sum(row.lines.map((line) => line.paidMxn)),
    created_at: row.createdAt,
    closed_at: row.closedAt,
  });
  const settle = (cut: FakeCut, line: FakeCutLine, amount: number, reference: string): void => {
    line.paidMxn = Math.min(line.payableMxn, amount);
    line.reference = reference;
    line.paidAt = nowIso();
    if (cut.lines.every((row) => row.payableMxn === 0 || row.paidAt !== null)) cut.status = 'paid';
  };
  const linesNow = (): FakeCutLine[] =>
    state.promoters
      .filter((row) => row.earnedMxn > 0)
      .map((row) => ({
        promoterId: row.id,
        payableMxn: Math.max(owed(row), 0),
        paidMxn: 0,
        reference: null,
        paidAt: null,
      }));
  const addCut = (month: string, status: 'draft' | 'closed'): FakeCut => {
    const lines = linesNow();
    const cut: FakeCut = {
      id: nextId('50000008'),
      month,
      status: status === 'closed' && lines.every((row) => row.payableMxn === 0) ? 'paid' : status,
      createdAt: nowIso(),
      closedAt: status === 'closed' ? nowIso() : null,
      lines,
    };
    state.cuts.unshift(cut);
    return cut;
  };
  const cutOf = (id: unknown): FakeCut => {
    const found = state.cuts.find((row) => row.id === id);
    if (!found) throw invalid('El corte no existe');
    return found;
  };

  // ------------------------------------------------------------------ Próximos cursos
  const liveUpcoming = (id: unknown): FakeUpcoming => {
    const found = state.upcoming.find((row) => row.id === id && !row.removed);
    if (!found) throw invalid('Ese curso no existe o ya se eliminó');
    return found;
  };
  const upcomingFields = (args: Record<string, unknown>, oldCode: string | null) => {
    const title = str(args.p_title).trim().replace(/\s+/g, ' ');
    const code = str(args.p_coupon_code).trim().toUpperCase() || null;
    const discountPct = num(args.p_discount_pct) ?? -1;
    if (title.length < 1 || title.length > 120) {
      throw invalid('Escribe el título, hasta 120 caracteres');
    }
    if (code !== null && code !== oldCode && !/^[A-Z0-9]{4,15}$/.test(code)) {
      throw invalid('El código lleva de 4 a 15 letras o números, sin espacios ni guiones');
    }
    if (discountPct < 0 || discountPct > 100) {
      throw invalid('El descuento va de 0 a 100 por ciento');
    }
    if (code !== null && (discountPct < 1 || discountPct > 99)) {
      throw invalid('Con un código, el descuento va de 1 a 99 por ciento');
    }
    return {
      title,
      blurb: str(args.p_blurb).trim(),
      terms: str(args.p_terms).trim(),
      couponCode: code,
      discountPct,
      discountDays: num(args.p_discount_days) ?? 0,
      codeLimit: num(args.p_code_limit),
    };
  };
  const registered = (slug: unknown): FakeRegistration[] =>
    state.registrations.filter((row) => typeof slug !== 'string' || row.slug === slug);
  const buyersOf = (rows: FakeSale[]): number => new Set(rows.map((row) => row.buyerId)).size;
  /** Las ventas de cada periodo, las de todo el rango y las del anterior */
  const soldIn = ({ starts, back }: { starts: number[]; back: number | null }) => {
    const until = Date.now() + ZONE;
    const first = starts[0] ?? 0;
    return {
      slots: starts.map((start, i) => ({
        start: stamp(start),
        rows: salesSince(start, starts[i + 1] ?? Infinity),
      })),
      all: salesSince(first, Infinity),
      before: back === null ? null : salesSince(first - back, Math.min(until - back, first)),
    };
  };

  return {
    admin_sales_series: (args) => {
      const span = windowOf(args.p_range);
      const { slots, all, before } = soldIn(span);
      return {
        bucket: span.bucket,
        points: slots.map(({ start, rows }) => ({
          start,
          income_mxn: sum(rows.map(net)),
          students: buyersOf(rows),
        })),
        total_mxn: sum(all.map(net)),
        previous_mxn: before === null ? null : sum(before.map(net)),
      };
    },
    admin_sales_series_detail: (args) => {
      const now = Date.now();
      const firstSale = Math.min(now, ...state.sales.map(paidAt));
      const span = shortPeriods(str(args.p_range), now, firstSale);
      const { slots, all, before } = soldIn(span);
      return {
        bucket: span.bucket,
        points: slots.map(({ start, rows }) => ({
          start,
          income_mxn: sum(rows.map(net)),
          sales: rows.length,
          students: buyersOf(rows),
        })),
        total_mxn: sum(all.map(net)),
        previous_mxn: before === null ? null : sum(before.map(net)),
        total_sales: all.length,
        previous_sales: before === null ? null : before.length,
        total_students: buyersOf(all),
        previous_students: before === null ? null : buyersOf(before),
      };
    },
    admin_sales_by_instructor: (args) =>
      [...byInstructor(inRange(args.p_range))]
        .map(([instructorId, rows]) => {
          const gross = sum(rows.map((row) => row.grossMxn));
          const royalty =
            instructorId === null ? 0 : sum(royaltyOf(rows).map((part) => part.amount));
          const referred = rows.filter((row) => row.commissionMxn > 0);
          return {
            instructor_id: instructorId,
            name: rows[0]?.instructorName ?? null,
            students: new Set(rows.map((row) => row.buyerId)).size,
            promoter_pct: pct(sum(referred.map((row) => row.grossMxn)), gross),
            refund_pct: pct(sum(rows.map((row) => row.grossMxn - net(row))), gross),
            royalty_mxn: royalty,
            balance_mxn: cents(sum(rows.map(baseOf)) - royalty),
          };
        })
        .sort((a, b) => b.balance_mxn - a.balance_mxn),
    admin_royalty: () => currentTerm()?.shares ?? [],
    admin_set_royalty: (args) => {
      if (!Array.isArray(args.p_shares)) throw invalid('Las partes de la regalía no llegaron bien');
      const shares = (args.p_shares as Record<string, unknown>[]).map((share) => ({
        label: str(share.label).trim(),
        pct: num(share.pct) ?? 0,
      }));
      if (shares.length > 6) throw invalid('La regalía lleva hasta 6 partes');
      if (shares.some((share) => share.label.length < 1 || share.label.length > 60)) {
        throw invalid('El nombre de cada parte lleva de 1 a 60 letras');
      }
      if (new Set(shares.map((share) => share.label.toLowerCase())).size < shares.length) {
        throw invalid('Dos partes tienen el mismo nombre');
      }
      if (shares.some((share) => share.pct <= 0 || cents(share.pct) !== share.pct)) {
        throw invalid('Cada porcentaje es mayor a 0 y lleva hasta 2 decimales');
      }
      if (sum(shares.map((share) => share.pct)) >= 100) {
        throw invalid('La suma de las partes tiene que ser menor a 100');
      }
      if (JSON.stringify(shares) === JSON.stringify(currentTerm()?.shares ?? [])) return false;
      state.royalty.push({ sinceDaysAgo: state.royalty.length === 0 ? Infinity : 0, shares });
      return true;
    },
    admin_royalty_split: (args) => {
      const totals = new Map<string, number>();
      for (const share of currentTerm()?.shares ?? []) totals.set(share.label, 0);
      for (const [instructorId, rows] of byInstructor(inRange(args.p_range))) {
        if (instructorId === null) continue;
        for (const part of royaltyOf(rows)) {
          totals.set(part.label, cents((totals.get(part.label) ?? 0) + part.amount));
        }
      }
      return [...totals].map(([label, amount]) => ({ label, amount_mxn: amount }));
    },
    admin_royalty_report: (args) => {
      const month = `${(str(args.p_month) || monthOf(Date.now())).slice(0, 7)}-01`;
      const { since, ivaPct, isrWithholdingPct, ivaWithholdingPct } = taxesAt(month);
      const steps = (rows: FakeSale[], nobody: boolean) => {
        const gross = sum(rows.map((row) => row.grossMxn));
        const sold = sum(rows.map(withoutIva));
        const royalty = nobody ? 0 : sum(royaltyOf(rows).map((part) => part.amount));
        const base = sum(rows.map(baseOf));
        const balance = cents(base - royalty);
        const withheld = (rate: number): number =>
          nobody ? 0 : cents((Math.max(balance, 0) * rate) / 100);
        return {
          orders: rows.length,
          gross_mxn: gross,
          iva_mxn: cents(gross - sold),
          net_of_iva_mxn: sold,
          refunded_mxn: sum(rows.filter((row) => row.refunded).map(withoutIva)),
          commission_mxn: sum(rows.map((row) => (row.refunded ? 0 : row.commissionMxn))),
          royalty_base_mxn: base,
          royalty_mxn: royalty,
          balance_mxn: nobody ? 0 : balance,
          unassigned_mxn: nobody ? balance : 0,
          isr_withholding_mxn: withheld(isrWithholdingPct),
          iva_withholding_mxn: withheld(ivaWithholdingPct),
        };
      };
      const rows = [...byInstructor(state.sales.filter((row) => monthOf(paidAt(row)) === month))]
        .map(([instructorId, mine]) => ({
          instructor_id: instructorId,
          name: mine[0]?.instructorName ?? null,
          courses: [...new Set(mine.map((row) => row.title))].sort(),
          ...steps(mine, instructorId === null),
        }))
        .sort((a, b) => b.balance_mxn - a.balance_mxn);
      const totalOf = (some: typeof rows) =>
        Object.fromEntries(
          Object.keys(steps([], true)).map((key) => [
            key,
            sum(some.map((row) => row[key as keyof ReturnType<typeof steps>])),
          ]),
        );
      return {
        month,
        taxes: { ivaPct, isrWithholdingPct, ivaWithholdingPct, since, configured: true },
        history: taxHistory,
        rows,
        instructors: totalOf(rows.filter((row) => row.instructor_id !== null)),
        total: totalOf(rows),
        unassigned: [],
      };
    },
    admin_set_royalty_taxes: (args) => {
      const next = {
        ivaPct: num(args.p_iva_pct) ?? -1,
        isrWithholdingPct: num(args.p_isr_withholding_pct) ?? -1,
        ivaWithholdingPct: num(args.p_iva_withholding_pct) ?? -1,
      };
      if (Object.values(next).some((value) => value < 0 || value > 50)) {
        throw invalid('Cada porcentaje va de 0 a 50');
      }
      const since = str(args.p_from);
      if (!since.endsWith('-01') || since < monthOf(Date.now())) {
        throw invalid('Los meses que ya pasaron no cambian de tasa');
      }
      const before = taxesAt(since);
      if (
        next.ivaPct === before.ivaPct &&
        next.isrWithholdingPct === before.isrWithholdingPct &&
        next.ivaWithholdingPct === before.ivaWithholdingPct
      ) {
        return false;
      }
      const change = {
        ...next,
        since,
        changedAt: new Date().toISOString(),
        changedBy: 'Admin de prueba',
      };
      // El orden es estable, así que con la misma fecha el nuevo queda primero
      taxHistory = [change, ...taxHistory].sort((a, b) =>
        (b.since ?? '').localeCompare(a.since ?? ''),
      );
      return true;
    },
    admin_order: (args) =>
      state.sales
        .filter((row) => row.id === args.p_order)
        .map((row) => {
          const at = new Date(paidAt(row)).toISOString();
          return {
            id: row.id,
            user_id: row.buyerId,
            alias: row.buyerAlias,
            email: 'compra@prueba.invalid',
            kind: 'subject',
            title: row.title,
            list_price_mxn: row.grossMxn,
            credits_applied_mxn: 0,
            charged_mxn: row.grossMxn,
            method: 'card',
            status: row.refunded ? 'refunded' : 'paid',
            created_at: at,
            paid_at: at,
            incident_count: row.refunded ? 1 : 0,
            total: 1,
          };
        }),

    admin_list_coupons: () =>
      state.coupons.filter((row) => !state.removedCoupons.includes(row.id)).map(couponRow),
    admin_create_coupon: (args) => {
      const code = str(args.p_code).trim().toUpperCase();
      if (!/^[A-Z0-9]{4,15}$/.test(code)) {
        throw invalid('El código lleva de 4 a 15 letras o números, sin espacios ni guiones');
      }
      // Un cupón eliminado conserva su código
      if (state.coupons.some((row) => row.code === code)) {
        throw new Refusal('23505', 'Ese código ya existe');
      }
      const scope =
        args.p_scope === 'products' || args.p_scope === 'subjects' ? args.p_scope : 'all';
      const created: FakeCoupon = {
        id: nextId('50000004'),
        code,
        kind: args.p_kind === 'fixed' ? 'fixed' : 'percent',
        value: num(args.p_value) ?? 0,
        validFrom: str(args.p_valid_from) || nowIso(),
        validUntil: str(args.p_valid_until) || null,
        maxRedemptions: num(args.p_max_redemptions),
        maxPerUser: num(args.p_max_per_user) ?? 1,
        scope,
        productIds: list(args.p_products),
        subjectIds: list(args.p_subjects),
        active: true,
        note: str(args.p_note).trim() || null,
        createdAt: nowIso(),
        paidUses: 0,
        discountGivenMxn: 0,
      };
      checkCoupon(created);
      state.coupons.unshift(created);
      return created.id;
    },
    admin_update_coupon: (args) => {
      const current = liveCoupon(args.p_coupon);
      const patch = (args.p_patch ?? {}) as Partial<FakeCoupon>;
      if ('code' in patch) throw invalid('El código de un cupón no cambia');
      const next: FakeCoupon = { ...current, ...patch };
      if ('validFrom' in patch) next.validFrom = patch.validFrom ?? nowIso();
      if (next.scope !== 'products') next.productIds = [];
      if (next.scope !== 'subjects') next.subjectIds = [];
      checkCoupon(next);
      const changed = JSON.stringify(next) !== JSON.stringify(current);
      Object.assign(current, next);
      return changed;
    },
    admin_remove_coupon: (args) => {
      const found = state.coupons.find((row) => row.id === args.p_coupon);
      if (!found) throw invalid('El cupón no existe');
      if (state.removedCoupons.includes(found.id)) return false;
      state.removedCoupons.push(found.id);
      return true;
    },

    admin_list_commission_balances: () =>
      state.promoters
        .map((row) => ({
          promoter_id: row.id,
          alias: row.alias,
          email: row.email,
          active: row.active,
          direct_pct: row.directPct,
          second_pct: row.secondPct,
          available_mxn: row.earnedMxn,
          pending_mxn: row.pendingMxn,
          paid_mxn: row.paidMxn,
          balance_mxn: owed(row),
        }))
        .sort((a, b) => b.balance_mxn - a.balance_mxn),
    admin_list_commission_cuts: () => state.cuts.map(cutRow),
    admin_commission_cut_lines: (args) =>
      cutOf(args.p_cut).lines.map((line) => {
        const promoter = state.promoters.find((row) => row.id === line.promoterId);
        return {
          promoter_id: line.promoterId,
          alias: promoter?.alias ?? null,
          email: promoter?.email ?? null,
          accrued_mxn: line.payableMxn,
          reversed_mxn: 0,
          previous_paid_mxn: 0,
          balance_mxn: line.payableMxn,
          payable_mxn: line.payableMxn,
          paid_mxn: line.paidMxn,
          reference: line.reference,
          paid_at: line.paidAt,
        };
      }),
    admin_list_commission_skips: () => [],
    admin_list_credit_balances: () => [],
    admin_refresh_commission_cuts: () => {
      const months = state.monthsToCut.splice(0);
      for (const month of months) {
        // Lo que no se pagó de un corte pasa al siguiente
        for (const cut of state.cuts) if (cut.status === 'closed') cut.status = 'abandoned';
        addCut(month, 'closed');
      }
      return months.length;
    },
    admin_pay_promoter: (args) => {
      const reference = referenceOf(args.p_reference);
      const promoter = promoterOf(args.p_promoter);
      const amount = owed(promoter);
      if (amount <= 0) throw invalid('Ese promotor no tiene saldo por pagar');
      const expected = num(args.p_expected_mxn);
      if (expected !== null && expected !== amount) {
        throw invalid(
          `El saldo cambió y ahora es de ${amount.toFixed(2)} pesos. Revísalo antes de registrar el pago`,
        );
      }
      promoter.paidMxn = cents(promoter.paidMxn + amount);
      const cut = state.cuts[0];
      const line = cut?.lines.find((row) => row.promoterId === promoter.id);
      if (cut?.status === 'closed' && line && line.payableMxn > 0 && line.paidAt === null) {
        settle(cut, line, amount, reference);
      }
      return amount;
    },
    admin_commission_cut_draft: (args) => {
      const month = str(args.p_month).slice(0, 10);
      const open = state.cuts.find((row) => row.status === 'draft');
      if (open) open.lines = linesNow();
      state.monthsToCut = state.monthsToCut.filter((row) => row !== month);
      const cut = open ?? addCut(month, 'draft');
      return { cut_id: cut.id, status: cut.status };
    },
    admin_close_commission_cut: (args) => {
      const cut = cutOf(args.p_cut);
      if (cut.status !== 'draft') throw invalid('Ese corte ya está cerrado');
      cut.status = cut.lines.every((row) => row.payableMxn === 0) ? 'paid' : 'closed';
      cut.closedAt = nowIso();
      return { cut_id: cut.id, status: cut.status };
    },
    admin_record_commission_payout: (args) => {
      const reference = referenceOf(args.p_reference);
      const cut = cutOf(args.p_cut);
      const line = cut.lines.find((row) => row.promoterId === args.p_promoter);
      if (cut.status !== 'closed' || line?.paidAt !== null) {
        throw invalid('Ese pago ya está registrado');
      }
      const promoter = promoterOf(args.p_promoter);
      promoter.paidMxn = cents(promoter.paidMxn + line.payableMxn);
      settle(cut, line, line.payableMxn, reference);
      return (counter += 1);
    },
    admin_abandon_commission_cut: (args) => {
      const cut = cutOf(args.p_cut);
      if (cut.status !== 'closed') throw invalid('Solo se termina un corte cerrado');
      cut.status = 'abandoned';
      const unpaid = cut.lines.filter((row) => row.paidAt === null);
      return { unpaid_mxn: sum(unpaid.map((row) => row.payableMxn)) };
    },

    admin_list_upcoming: () =>
      state.upcoming
        .filter((row) => !row.removed)
        .map((row) => {
          const people = registered(row.slug);
          return {
            id: row.id,
            slug: row.slug,
            title: row.title,
            blurb: row.blurb,
            terms: row.terms,
            active: row.active,
            coupon_code: row.couponCode,
            discount_pct: row.discountPct,
            discount_days: row.discountDays,
            code_limit: row.codeLimit,
            codes_sent: 0,
            registered: people.length,
            interests: countBy(people.map((person) => person.interest)),
            stages: countBy(people.map((person) => person.stage ?? 'none')),
            created_at: '2026-12-14T12:00:00+00:00',
          };
        }),
    admin_create_upcoming: (args) => {
      const fields = upcomingFields(args, null);
      const base = slugOf(fields.title);
      let slug = base;
      for (let n = 2; state.upcoming.some((row) => row.slug === slug); n += 1) {
        slug = `${base}-${String(n)}`;
      }
      const id = nextId('50000006');
      state.upcoming.push({ id, slug, active: false, removed: false, ...fields });
      return id;
    },
    admin_update_upcoming: (args) => {
      const current = liveUpcoming(args.p_id);
      const next = { ...current, ...upcomingFields(args, current.couponCode) };
      const changed = JSON.stringify(next) !== JSON.stringify(current);
      Object.assign(current, next);
      return changed;
    },
    admin_set_upcoming_active: (args) => {
      const current = liveUpcoming(args.p_id);
      const changed = current.active !== (args.p_active === true);
      current.active = args.p_active === true;
      return changed;
    },
    admin_remove_upcoming: (args) => {
      const found = state.upcoming.find((row) => row.id === args.p_id);
      if (!found) throw invalid('Ese curso no existe');
      if (found.removed) return false;
      found.active = false;
      found.removed = true;
      return true;
    },
    admin_list_waitlist: (args) => {
      const offset = num(args.p_offset) ?? 0;
      return registered(args.p_slug)
        .slice(offset, offset + (num(args.p_limit) ?? 50))
        .map((row) => ({
          id: row.id,
          slug: row.slug,
          name: row.name,
          email: row.email,
          interest: row.interest,
          interest_other: null,
          stage: row.stage,
          semester: null,
          university: null,
          specialty: null,
          specialty_other: null,
          referral_code: null,
          discount_pct: 15,
          discount_days: 14,
          created_at: row.createdAt,
        }));
    },
    admin_waitlist_counts: (args) => {
      const people = registered(args.p_slug);
      return {
        total: people.length,
        byInterest: countBy(people.map((row) => row.interest)),
        byStage: countBy(people.map((row) => row.stage ?? 'none')),
      };
    },
  };
}

const cors = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  vary: 'origin',
});

/** Se instala después del servidor de cursos, así sus funciones ganan. initial cambia una parte del estado sembrado */
export async function installMoneyServer(
  context: BrowserContext,
  initial: Partial<MoneyState> = {},
): Promise<MoneyServer> {
  const state = seedMoney(initial);
  const calls: MoneyCall[] = [];
  const failures = new Map<string, { code: string; message: string }>();
  const handlers = handlersFor(state);

  await context.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    const handler = Object.hasOwn(handlers, name) ? handlers[name] : undefined;
    if (!handler || request.method() !== 'POST') {
      await route.fallback();
      return;
    }
    const headers = { ...cors(request), 'content-type': 'application/json' };
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, headers, body: JSON.stringify(body) });
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ name, args });
    const failure = failures.get(name);
    if (failure) {
      await json({ ...failure, details: null, hint: null }, 400);
      return;
    }
    try {
      await json(handler(args));
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      const body = { code: error.code, message: error.message, details: null, hint: null };
      await json(body, error.code === '23505' ? 409 : 400);
    }
  });

  return {
    state,
    calls,
    callsTo: (name) => calls.filter((call) => call.name === name),
    fail: (name, error) => {
      if (error) failures.set(name, error);
      else failures.delete(name);
    },
  };
}
