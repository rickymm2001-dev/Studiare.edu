// @vitest-environment jsdom
// Lo que dicen los paneles del instructor sin abrirlos. Los datos y montos son de prueba
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeStoredFlags } from '@/config/featureFlags';
import { instructorApi } from '@/data/instructor/api';
import { fail, ok } from '@/data/instructor/fakeApi';
import { INSTRUCTOR_PAGE_SIZE } from '@/data/instructor/instructorApi';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { instructorStatus } from './instructorStatus';

vi.mock('@/data/instructor/api', async () => {
  const { fakeApi } = await import('@/data/instructor/fakeApi');
  return { instructorApi: fakeApi() };
});

const text = boardsText.instructor.status;
const ids = panelsNav.instructorPanels;
const read = async (id: string) => (await instructorStatus[id]?.())?.status;
const answer = (name: 'listStudents' | 'salesByMonth' | 'getBookingUrl', value: unknown) => {
  vi.mocked(instructorApi[name]).mockResolvedValue(value as never);
};
const students = (...subjects: string[]) =>
  ok(subjects.map((subjectId) => ({ alias: 'Prueba', subjectId })));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  writeStoredFlags(null);
});

describe('instructorStatus', () => {
  it('cuenta alumnos con un curso y accesos con varios, para no contar a alguien dos veces', async () => {
    answer('listStudents', students('a', 'a', 'a'));
    expect(await read(ids.students)).toBe('3 alumnos con acceso');
    answer('listStudents', students('a', 'b'));
    expect(await read(ids.students)).toBe('2 accesos a tus cursos');
    answer('listStudents', students());
    expect(await read(ids.students)).toBe('Todavía no hay alumnos con acceso');
  });

  it('con la primera página llena no da una cuenta que no sabe', async () => {
    answer('listStudents', students(...Array.from({ length: INSTRUCTOR_PAGE_SIZE }, () => 'a')));
    expect(await read(ids.students)).toBe(text.students(INSTRUCTOR_PAGE_SIZE, 1, true));
    expect(await read(ids.students)).not.toMatch(/alumnos/);
  });

  it('dice las compras del mes que corre', async () => {
    answer('salesByMonth', ok([{ month: '2027-03-01', orders: 2, totalMxn: 3.5 }]));
    expect(await read(ids.sales)).toBe('2 compras este mes, $3.50');
    expect(instructorApi.salesByMonth).toHaveBeenCalledWith(1);
    answer('salesByMonth', ok([]));
    expect(await read(ids.sales)).toBe(text.noSales);
  });

  it('dice si ya hay enlace de citas, y lo que falló se calla', async () => {
    writeStoredFlags({ courseBooking: true });
    answer('getBookingUrl', ok(''));
    expect(await read(ids.booking)).toBe(text.noBooking);
    answer('getBookingUrl', ok('https://citas.ejemplo.mx'));
    expect(await read(ids.booking)).toBe(text.booking);
    answer('getBookingUrl', fail('network'));
    expect(await read(ids.booking)).toBeUndefined();
  });

  it('sin courseBooking no dice nada de la página de citas ni la pide, porque el alumno no ve el enlace', async () => {
    writeStoredFlags({ courseBooking: false });
    answer('getBookingUrl', ok('https://citas.ejemplo.mx'));
    expect(await read(ids.booking)).toBeUndefined();
    expect(instructorApi.getBookingUrl).not.toHaveBeenCalled();
  });
});
