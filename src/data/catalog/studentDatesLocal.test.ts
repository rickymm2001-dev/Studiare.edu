// @vitest-environment jsdom
// Las fechas que recuerda este equipo se quitan al cerrar sesión, que es donde terminan Borrar mis datos y Eliminar mi cuenta
import { beforeEach, expect, it, vi } from 'vitest';
import { usePreferences } from '@/app/preferences';
import { readCachedDates, writeCachedDates, type StudentDate } from './studentDates';
import { forgetStudentDates } from './studentDatesLocal';

// Sin nube, para que cerrar sesión no baje el SDK de Supabase
vi.mock('@/data/cloud/client', () => ({
  cloudConfigured: () => false,
  forgetStoredCloudSession: () => undefined,
  loadCloud: () => Promise.resolve(null),
}));

const DATE: StudentDate = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'other',
  subjectId: null,
  subjectTitle: null,
  day: '2027-02-03',
  note: 'Mi nota',
  isPrivate: true,
};

beforeEach(() => {
  localStorage.clear();
  writeCachedDates('ana', [DATE]);
  expect(readCachedDates('ana')).toEqual([DATE]);
});

it('forgetStudentDates las quita', () => {
  forgetStudentDates();
  expect(readCachedDates('ana')).toEqual([]);
});

it('cerrar sesión también', () => {
  usePreferences.getState().signOut();
  expect(readCachedDates('ana')).toEqual([]);
});
