// Personas de prueba para las pruebas del panel Personas. Cada llamada se puede cambiar y contar. Ningún dato es real
import { vi } from 'vitest';
import type { DirectoryApi, DirectoryRow, PersonDevice } from '@/data/admin/people/directoryTypes';
import type { InstructorFile, InstructorFileApi } from '@/data/admin/people/instructorFileTypes';
import type { PeopleApi, PeopleResult, SanctionState } from '@/data/admin/people/peopleApi';
import { fakeApi } from '../courseAdminFakeApi';

export const ANA = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
export const NAME = 'Alumna de Prueba';

export const person = (patch: Partial<DirectoryRow> = {}): DirectoryRow => ({
  userId: ANA,
  alias: 'alu',
  fullName: NAME,
  email: 'alumna@ejemplo.mx',
  university: 'Universidad de Prueba',
  role: 'student',
  promoter: false,
  courses: 3,
  createdAt: '2026-11-01T18:00:00Z',
  ...patch,
});

export const file = (patch: Partial<InstructorFile> = {}): InstructorFile => ({
  userId: ANA,
  slug: 'instructora-de-prueba',
  displayName: 'Instructora de Prueba',
  tagline: 'Enseña con ejemplos',
  bio: 'Semblanza de prueba.',
  photoUrl: 'https://ejemplo.mx/foto.jpg',
  discipline: 'Fisiología',
  license: '12345678',
  university: 'Universidad de Prueba',
  extras: {},
  birthDate: '2001-02-13',
  courses: ['Curso de prueba'],
  memberSince: '2026-12-10T18:00:00Z',
  bioState: 'review',
  photoState: 'approved',
  bioRequestedAt: null,
  photoRequestedAt: null,
  published: false,
  ...patch,
});

export const ok = <T>(value: T): PeopleResult<T> => ({ ok: true, value });

/** Una cuenta sin suspensión, que se puede suspender y con el ajuste de quitar compras apagado */
export const sanctionState = (patch: Partial<SanctionState> = {}): SanctionState => ({
  suspension: null,
  blocker: null,
  times: 0,
  purchaseRevokeEnabled: false,
  ...patch,
});
const yes = () => Promise.resolve(ok(true as const));

const DEVICES: PersonDevice[] = [
  { id: '1', label: 'Safari en iOS', lastSeenAt: '2026-12-14T18:00:00Z' },
  { id: '2', label: null, lastSeenAt: null },
];

export function fakeWorld(
  options: { rows?: DirectoryRow[]; total?: number; file?: InstructorFile | null } = {},
) {
  const rows = options.rows ?? [person()];
  const api = {
    search: vi.fn<PeopleApi['search']>(() => Promise.resolve(ok({ people: [], total: 0 }))),
    standing: vi.fn<PeopleApi['standing']>(() =>
      Promise.resolve(ok({ subjectCount: null, promoter: null })),
    ),
    log: vi.fn<PeopleApi['log']>(() => Promise.resolve(ok([]))),
    setRole: vi.fn<PeopleApi['setRole']>(yes),
    setInstructor: vi.fn<PeopleApi['setInstructor']>(yes),
    savePromoter: vi.fn<PeopleApi['savePromoter']>(yes),
    revokePromoter: vi.fn<PeopleApi['revokePromoter']>(() => Promise.resolve(ok(true))),
    deleteCheck: vi.fn<PeopleApi['deleteCheck']>(() => Promise.resolve(ok({ blocker: null }))),
    deleteUser: vi.fn<PeopleApi['deleteUser']>(yes),
    sanctionState: vi.fn<PeopleApi['sanctionState']>(() => Promise.resolve(ok(sanctionState()))),
    suspend: vi.fn<PeopleApi['suspend']>(yes),
    unsuspend: vi.fn<PeopleApi['unsuspend']>(() => Promise.resolve(ok(true))),
    revokePurchasedAccess: vi.fn<PeopleApi['revokePurchasedAccess']>(() =>
      Promise.resolve(ok(true)),
    ),
  };
  const directory = {
    list: vi.fn<DirectoryApi['list']>(() =>
      Promise.resolve(ok({ rows, total: options.total ?? rows.length })),
    ),
    counts: vi.fn<DirectoryApi['counts']>(() =>
      Promise.resolve(ok({ activeStudents: 1, activeInstructors: 0, profilesToReview: 0 })),
    ),
    devices: vi.fn<DirectoryApi['devices']>(() => Promise.resolve(ok(DEVICES))),
    releaseDevice: vi.fn<DirectoryApi['releaseDevice']>(yes),
  };
  const files = {
    read: vi.fn<InstructorFileApi['read']>(() =>
      Promise.resolve(ok(options.file === undefined ? file() : options.file)),
    ),
    save: vi.fn<InstructorFileApi['save']>(yes),
    savePhoto: vi.fn<InstructorFileApi['savePhoto']>(yes),
    review: vi.fn<InstructorFileApi['review']>(yes),
    request: vi.fn<InstructorFileApi['request']>(yes),
    publish: vi.fn<InstructorFileApi['publish']>(yes),
  };
  return { api, directory, files, courses: fakeApi(), recount: vi.fn<() => void>() };
}
export type FakeWorld = ReturnType<typeof fakeWorld>;
