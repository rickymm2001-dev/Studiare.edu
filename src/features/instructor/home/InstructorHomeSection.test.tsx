// @vitest-environment jsdom
// Inicio del Panel del instructor. Lo que le falta a cada curso, sus alumnos, sus ventas con y sin la cuenta de la regalía,
// sus cuestionarios y sus reseñas. Con datos, vacío y con una lectura caída. Todos los datos son inventados
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeStoredFlags } from '@/config/featureFlags';
import { formatMxn } from '@/data/admin/courses/money';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import { SERVER_UPDATE_NEEDED } from '@/data/instructor/instructorApi';
import type { LoadPublicReviews } from '@/features/store/loaders';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { createInstructorHomeReaders, datesOf, studentsOf } from './homeData';
import { InstructorHomeContext } from './homeContext';
import { InstructorHomeSection } from './InstructorHomeSection';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  localStorage.clear();
  writeStoredFlags({ courseReviews: true, studentDates: true });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const text = panelHomeText.instructor;
const NOW = new Date('2027-02-10T18:00:00Z');
const subject = (id: string, status: string) => ({
  id,
  slug: `${id}-slug`,
  title: `Curso ${id}`,
  description: '',
  status,
  blockCount: 1,
  lessonCount: 2,
});
const lesson = (id: string, status: string, assetCount: number) => ({
  id,
  title: id,
  status,
  durationSeconds: null,
  assetCount,
  quizCount: 0,
});
const tree = (lessons: unknown[]) => ok({ blocks: [{ id: 'b', lessons }] });
const catalog = (offer: unknown): StoreCatalog =>
  ({ subjects: [{ id: 'a', offer, blocks: [] }] }) as unknown as StoreCatalog;

const show = (
  api = fakeApi(),
  prices = catalog(null),
  loadReviews: LoadPublicReviews = () => Promise.resolve({ ok: true, reviews: null }),
) =>
  render(
    <MemoryRouter>
      <InstructorHomeContext
        value={{
          lines: {},
          sections: [],
          readers: createInstructorHomeReaders({
            api,
            loadCatalog: () => Promise.resolve({ ok: true, catalog: prices }),
            loadReviews,
          }),
        }}
      >
        <InstructorHomeSection />
      </InstructorHomeContext>
    </MemoryRouter>,
  );
const card = (title: string) => within(screen.getByRole('region', { name: title }));

describe('cuentas de Inicio', () => {
  it('cuenta los accesos por curso y los que terminan en 30 días', () => {
    const row = (subjectId: string, accessUntil: string) => ({
      alias: 'x',
      subjectId,
      subjectTitle: subjectId,
      accessUntil,
      lessonsDone: 0,
      lessonsTotal: 1,
    });
    expect(
      studentsOf(
        [
          row('a', '2027-02-20T00:00:00Z'),
          row('b', '2027-08-01T00:00:00Z'),
          row('b', '2027-08-01T00:00:00Z'),
        ],
        false,
        NOW,
      ),
    ).toEqual({
      total: 3,
      more: false,
      ending: 1,
      byCourse: [
        { id: 'b', title: 'b', students: 2 },
        { id: 'a', title: 'a', students: 1 },
      ],
    });
  });

  it('las fechas llegan hasta 30 días adelante', () => {
    const group = (day: string) => ({
      key: day,
      day,
      kind: 'partial' as const,
      subjectTitle: 'Curso',
      entries: [{ label: 'x', note: '' }],
    });
    const dates = datesOf([group('2027-02-11'), group('2027-03-12'), group('2027-03-13')], NOW);
    expect(dates.groups.map((item) => item.day)).toEqual(['2027-02-11', '2027-03-12']);
  });
});

describe('InstructorHomeSection', () => {
  it('sin nada, cada tarjeta lo dice y la de cursos invita a crear el primero', async () => {
    show();
    for (const copy of [text.courses, text.students, text.sales, text.quizzes, text.dates]) {
      expect(await card(copy.title).findByText(copy.empty)).toBeVisible();
      expect(card(copy.title).getByText(copy.period)).toBeVisible();
      expect(card(copy.title).getByRole('link', { name: copy.link })).toBeInTheDocument();
    }
    expect(await card(text.reviews.title).findByText(text.reviews.empty)).toBeVisible();
    expect(screen.getByRole('link', { name: text.courses.create })).toHaveAttribute(
      'href',
      panelsNav.paths.instructorCourses,
    );
  });

  it('dice lo que le falta a cada curso y lleva a editarlo', async () => {
    const api = fakeApi({
      listSubjects: vi.fn(() =>
        Promise.resolve(ok([subject('a', 'published'), subject('b', 'draft')])),
      ),
      getSubject: vi.fn((id: string) =>
        Promise.resolve(
          id === 'a'
            ? tree([lesson('1', 'published', 0), lesson('2', 'pending', 1)])
            : fail('network'),
        ),
      ),
    });
    show(api);
    const courses = card(text.courses.title);
    expect(await courses.findByText(text.courses.noPrice)).toBeVisible();
    expect(courses.getByText(text.courses.noMaterial(1))).toBeVisible();
    expect(courses.getByText(text.courses.waiting(1))).toBeVisible();
    // Las clases de uno que no contesta no tumban la tarjeta
    expect(courses.getByText(text.courses.unread)).toBeVisible();
    expect(courses.getByRole('link', { name: text.courses.editFor('Curso a') })).toHaveAttribute(
      'href',
      panelsLaneText.instructor.subjectPath('a'),
    );
  });

  it('un curso completo y con precio no pide nada', async () => {
    const api = fakeApi({
      listSubjects: vi.fn(() => Promise.resolve(ok([subject('a', 'published')]))),
      getSubject: vi.fn(() => Promise.resolve(tree([lesson('1', 'published', 2)]))),
    });
    show(api, catalog({ productId: 'p', priceMxn: 1, accessMonths: 1 }));
    expect(await screen.findByText(text.courses.complete)).toBeVisible();
    expect(screen.queryByText(text.courses.noPrice)).toBeNull();
  });

  it('las ventas dan lo que le toca, y sin la tasa o sin la función solo lo cobrado', async () => {
    const month = { orders: 3, grossMxn: 116, royaltyMxn: 10, balanceMxn: 90, ivaPct: 16 };
    show(fakeApi({ earningsByMonth: vi.fn(() => Promise.resolve(ok([month]))) }));
    expect(await card(text.sales.title).findByText(formatMxn(90))).toBeVisible();
    cleanup();
    show(
      fakeApi({ earningsByMonth: vi.fn(() => Promise.resolve(ok([{ ...month, ivaPct: null }]))) }),
    );
    expect(await screen.findByText(text.sales.pending)).toBeVisible();
    expect(screen.queryByText(formatMxn(90))).toBeNull();
    cleanup();
    show(
      fakeApi({
        earningsByMonth: vi.fn(() => Promise.resolve(fail('invalid', SERVER_UPDATE_NEEDED))),
        salesByMonth: vi.fn(() =>
          Promise.resolve(ok([{ month: '2027-02-01', orders: 3, totalMxn: 116 }])),
        ),
      }),
    );
    expect(await screen.findByText(text.sales.onlyGross)).toBeVisible();
    expect(screen.getByText(formatMxn(116))).toBeVisible();
  });

  it('con pocos intentos los cuestionarios siguen calibrando', async () => {
    const quiz = {
      id: 'q',
      title: 'Uno',
      attempts: 2,
      lateAttempts: 0,
      calibrating: true,
      average: null,
    };
    show(
      fakeApi({
        listQuizResults: vi.fn(() => Promise.resolve(ok({ minAttempts: 5, quizzes: [quiz] }))),
      }),
    );
    const quizzes = card(text.quizzes.title);
    expect(await quizzes.findByText(text.quizzes.attempts(2))).toBeVisible();
    expect(quizzes.getByRole('status')).toHaveTextContent(text.quizzes.unit);
  });

  it('una lectura caída se queda en su tarjeta', async () => {
    show(
      fakeApi({
        listAllStudents: vi.fn(() => Promise.reject(new Error('sin red'))),
        listQuizResults: vi.fn(() => Promise.resolve(fail('invalid', SERVER_UPDATE_NEEDED))),
      }),
    );
    expect(await card(text.students.title).findByRole('alert')).toBeVisible();
    expect(await card(text.quizzes.title).findByText(panelFrameText.card.missing)).toBeVisible();
    expect(await card(text.sales.title).findByText(text.sales.empty)).toBeVisible();
  });

  it('las reseñas van de la más nueva a la más vieja, y sin su bandera no salen', async () => {
    const api = fakeApi({
      listSubjects: vi.fn(() => Promise.resolve(ok([subject('a', 'published')]))),
      getSubject: vi.fn(() => Promise.resolve(tree([]))),
    });
    const review = (body: string, updatedAt: string) => ({
      rating: 4,
      body,
      updatedAt,
      displayName: 'Alumna de prueba',
    });
    show(api, catalog(null), () =>
      Promise.resolve({
        ok: true,
        reviews: {
          average: 4,
          count: 2,
          reviews: [
            review('Vieja', '2027-01-01T00:00:00Z'),
            review('Nueva', '2027-02-01T00:00:00Z'),
          ],
        },
      }),
    );
    const list = await screen.findByRole('list', { name: text.reviews.title });
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Nueva');
    cleanup();
    writeStoredFlags({ courseReviews: false, studentDates: false });
    show();
    expect(screen.queryByRole('region', { name: text.reviews.title })).toBeNull();
    expect(screen.queryByRole('region', { name: text.dates.title })).toBeNull();
  });
});
