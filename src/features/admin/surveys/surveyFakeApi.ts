// Datos de prueba de las encuestas. Solo los usan las pruebas, ninguna persona de aquí existe
import { vi } from 'vitest';
import type {
  UpcomingAdminApi,
  UpcomingOpenPreview,
  UpcomingSurvey,
} from '@/data/admin/upcoming/types';
import type { WaitlistEntry } from '@/data/waitlist/waitlistAdmin';

export const survey = (patch: Partial<UpcomingSurvey> = {}): UpcomingSurvey => ({
  id: '00000000-0000-4000-9000-000000000001',
  slug: 'investigacion',
  title: 'Investigación',
  blurb: 'Curso de prueba',
  terms: 'Condiciones de prueba',
  active: true,
  couponCode: 'PRUEBA20',
  discountPct: 20,
  discountDays: 14,
  codeLimit: 100,
  registered: 2,
  interests: { thesis: 1, other: 1 },
  stages: { clinical: 1, none: 1 },
  ...patch,
});

export const entry = (n: number, patch: Partial<WaitlistEntry> = {}): WaitlistEntry => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  slug: 'investigacion',
  name: `Persona ${String(n)}`,
  email: `p${String(n)}@ejemplo.mx`,
  interest: 'thesis',
  interestOther: null,
  stage: 'clinical',
  semester: null,
  university: null,
  specialty: null,
  specialtyOther: null,
  referralCode: null,
  discountPct: 20,
  discountDays: 14,
  createdAt: '2027-01-10T12:00:00.000Z',
  origin: null,
  ...patch,
});

export const openPreview = (patch: Partial<UpcomingOpenPreview> = {}): UpcomingOpenPreview => ({
  total: 2,
  already: 0,
  pending: 2,
  withCode: 2,
  optedOut: 0,
  couponCode: 'PRUEBA20',
  couponReady: true,
  delivery: 'on',
  suggested: 'investigacion',
  subjects: [
    { slug: 'anatomia', title: 'Anatomía' },
    { slug: 'investigacion', title: 'Investigación clínica' },
  ],
  ...patch,
});

/** Una base en memoria que cambia con lo que hace la pantalla */
export function fakeSurveys(
  rows: UpcomingSurvey[] = [survey()],
  preview: UpcomingOpenPreview = openPreview(),
) {
  const state = { rows: [...rows], preview };
  const change = (id: string, patch: Partial<UpcomingSurvey>) => {
    state.rows = state.rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
    return Promise.resolve({ ok: true as const, value: true as const });
  };
  return {
    list: vi.fn<UpcomingAdminApi['list']>(() =>
      Promise.resolve({ ok: true, value: [...state.rows] }),
    ),
    create: vi.fn<UpcomingAdminApi['create']>((input) => {
      const id = `00000000-0000-4000-9000-00000000000${String(state.rows.length + 1)}`;
      state.rows.push(
        survey({
          ...input,
          id,
          slug: 'nueva',
          couponCode: input.couponCode === '' ? null : input.couponCode,
          active: false,
          registered: 0,
          interests: {},
          stages: {},
        }),
      );
      return Promise.resolve({ ok: true, value: id });
    }),
    update: vi.fn<UpcomingAdminApi['update']>((id, input) =>
      change(id, { ...input, couponCode: input.couponCode === '' ? null : input.couponCode }),
    ),
    setActive: vi.fn<UpcomingAdminApi['setActive']>((id, active) => change(id, { active })),
    remove: vi.fn<UpcomingAdminApi['remove']>((id) => {
      state.rows = state.rows.filter((row) => row.id !== id);
      return Promise.resolve({ ok: true, value: true });
    }),
    openPreview: vi.fn<UpcomingAdminApi['openPreview']>(() =>
      Promise.resolve({ ok: true, value: { ...state.preview } }),
    ),
    // Como la base, avisa a los pendientes una sola vez
    notifyOpen: vi.fn<UpcomingAdminApi['notifyOpen']>(() => {
      const { pending, withCode } = state.preview;
      state.preview = {
        ...state.preview,
        already: state.preview.already + pending,
        pending: 0,
        withCode: 0,
      };
      return Promise.resolve({ ok: true, value: { sent: true, queued: pending, withCode } });
    }),
  };
}
