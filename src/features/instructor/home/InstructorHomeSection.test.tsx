// @vitest-environment jsdom
// Resumen del Panel del instructor. El encabezado, las cifras con y sin la cuenta de la regalía, lo que tiene por atender, sus
// cursos, la gráfica, sus cuestionarios y sus reseñas. Con datos, vacío y con una lectura caída. Todos los datos son inventados
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeStoredFlags } from '@/config/featureFlags';
import { formatMxn } from '@/data/admin/courses/money';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import { SERVER_UPDATE_NEEDED, type InstructorResult } from '@/data/instructor/instructorApi';
import { instructorPath } from '@/features/instructors/paths';
import type { HomeResult } from '@/features/shared/panels/HomeCard';
import type { MyProfileLoaded } from '@/features/instructors/loaders';
import type { LoadPublicReviews } from '@/features/store/loaders';
import { boardsText } from '@/i18n/lanes/boards';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import {
  createInstructorHomeReaders,
  datesOf,
  salesMonths,
  studentsOf,
  type HomeProfile,
  type WeeklyActivity,
} from './homeData';
import { InstructorHomeContext } from './homeContext';
import { InstructorHomeSection } from './InstructorHomeSection';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  localStorage.clear();
  writeStoredFlags({ courseReviews: true, studentDates: true, instructorProfiles: false });
  // La foto se baja. Aquí no hay red, así que salen las iniciales
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('sin red')));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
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

const PROFILE: NonNullable<HomeProfile['profile']> = {
  slug: 'dra-prueba',
  displayName: 'Dra. Prueba',
  tagline: 'Da clases de prueba',
  bio: 'Semblanza',
  photoPath: 'foto.webp',
  photoUrl: 'https://fotos.prueba/foto.webp',
  discipline: null,
  license: null,
  university: null,
  extras: {},
  birthDate: null,
  bioState: 'approved',
  photoState: 'approved',
  published: true,
};

const show = (
  api = fakeApi(),
  prices = catalog(null),
  {
    loadReviews = () => Promise.resolve({ ok: true, reviews: null }),
    profile = { profile: PROFILE, requests: { bio: false, photo: false } },
    loadProfile = () => Promise.resolve({ ok: true, ...profile }),
    activity,
    now = NOW,
  }: {
    loadReviews?: LoadPublicReviews;
    profile?: HomeProfile;
    loadProfile?: () => Promise<MyProfileLoaded>;
    activity?: () => Promise<HomeResult<WeeklyActivity>>;
    now?: Date;
  } = {},
) =>
  render(
    <MemoryRouter>
      <InstructorHomeContext
        value={{
          ...createInstructorHomeReaders({
            api,
            loadCatalog: () => Promise.resolve({ ok: true, catalog: prices }),
            loadReviews,
            loadProfile,
            now: () => now,
          }),
          activity,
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

  it('el mes anterior de enero es diciembre, y el mes es el de México', () => {
    expect(salesMonths(NOW)).toEqual({ current: '2027-02', previous: '2027-01' });
    expect(salesMonths(new Date('2027-02-01T03:00:00Z'))).toEqual({
      current: '2027-01',
      previous: '2026-12',
    });
  });
});

describe('InstructorHomeSection', () => {
  const figures = () => within(screen.getByRole('region', { name: text.figures.label }));
  const month = {
    month: '2027-02-01',
    orders: 3,
    grossMxn: 116,
    royaltyMxn: 10,
    balanceMxn: 90,
    ivaPct: 16,
  };
  const withCourses = (...list: ReturnType<typeof subject>[]) => ({
    listSubjects: vi.fn(() => Promise.resolve(ok(list))),
  });

  it('sin nada, cada tarjeta lo dice y la de cursos invita a crear el primero', async () => {
    show();
    expect(await card(text.courses.title).findByText(text.courses.empty)).toBeVisible();
    expect(await card(text.attend.title).findByText(text.attend.empty)).toBeVisible();
    expect(await card(text.quizzes.title).findByText(text.quizzes.noQuizzes)).toBeVisible();
    expect(await card(text.dates.title).findByText(text.dates.empty)).toBeVisible();
    expect(await card(text.reviews.title).findByText(text.reviews.empty)).toBeVisible();
    expect(await figures().findByText(text.figures.noStudents)).toBeVisible();
    expect(figures().getByText(text.figures.noSales)).toBeVisible();
    for (const link of screen.getAllByRole('link', { name: text.header.createFirst })) {
      expect(link).toHaveAttribute('href', panelsNav.paths.instructorCourses);
    }
  });

  it('los enlaces de las tarjetas llevan a la pestaña donde quedó cada cosa', async () => {
    show();
    const href = (title: string, name: string) =>
      card(title).getByRole('link', { name }).getAttribute('href');
    await card(text.courses.title).findByText(text.courses.empty);
    expect(href(text.courses.title, text.courses.linkLabel)).toBe('/instructor/cursos');
    expect(href(text.quizzes.title, text.quizzes.linkLabel)).toBe(
      '/instructor/alumnos?tab=resultados',
    );
    expect(href(text.dates.title, text.dates.linkLabel)).toBe('/instructor/alumnos?tab=fechas');
  });

  it('el encabezado dice quién es, con su palomita y su página solo si ya se publicó', async () => {
    writeStoredFlags({ instructorProfiles: true });
    show();
    expect(await screen.findByRole('heading', { name: PROFILE.displayName })).toBeVisible();
    expect(screen.getByRole('img', { name: instructorsLaneText.verified })).toBeVisible();
    expect(screen.getByRole('link', { name: text.header.page })).toHaveAttribute(
      'href',
      instructorPath(PROFILE.slug),
    );
    cleanup();
    show(fakeApi(), catalog(null), {
      profile: { profile: { ...PROFILE, published: false }, requests: { bio: false, photo: true } },
    });
    // Lo que le pidieron sale en Por atender, con su botón
    expect(
      await card(text.attend.title).findByText(instructorsLaneText.board.requestedPhoto),
    ).toBeVisible();
    expect(screen.queryByRole('img', { name: instructorsLaneText.verified })).toBeNull();
    expect(screen.queryByRole('link', { name: text.header.page })).toBeNull();
  });

  it('si el perfil no se pudo leer lo dice, no afirma que todo está en orden y se puede reintentar', async () => {
    writeStoredFlags({ instructorProfiles: true });
    let down = true;
    show(fakeApi(), catalog(null), {
      loadProfile: () =>
        down
          ? Promise.reject(new Error('sin red'))
          : Promise.resolve({
              ok: true,
              profile: PROFILE,
              requests: { bio: true, photo: false },
            }),
    });
    const attend = card(text.attend.title);
    expect(await attend.findByRole('alert')).toHaveTextContent(text.attend.profileUnread);
    expect(attend.queryByText(text.attend.empty)).toBeNull();
    down = false;
    await userEvent
      .setup()
      .click(
        attend.getByRole('button', { name: panelFrameText.card.retryFor(text.attend.profile) }),
      );
    expect(await attend.findByText(instructorsLaneText.board.requestedBio)).toBeVisible();
    expect(attend.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('link', { name: text.header.page })).toBeVisible();
  });

  it('un alumno con dos cursos cuenta dos accesos, y la cifra no dice que son alumnos', async () => {
    const row = (subjectId: string) => ({
      alias: 'Alumna de prueba',
      subjectId,
      subjectTitle: subjectId,
      accessUntil: '2027-08-01T00:00:00Z',
      lessonsDone: 0,
      lessonsTotal: 1,
    });
    show(
      fakeApi({
        listAllStudents: vi.fn(() =>
          Promise.resolve(ok({ rows: [row('a'), row('b')], truncated: false })),
        ),
      }),
    );
    expect(await figures().findByText('2')).toBeVisible();
    expect(figures().getByText('Accesos vigentes')).toBeVisible();
    expect(figures().queryByText(/alumnos/i)).toBeNull();
  });

  it('sin gráfica, las reseñas van bajo Mis cursos y los exámenes bajo los cuestionarios, y con ella juntos en la otra columna', async () => {
    const parent = (title: string) => screen.getByRole('region', { name: title }).parentElement;
    show();
    await card(text.courses.title).findByText(text.courses.empty);
    expect(parent(text.reviews.title)).toBe(parent(text.courses.title));
    expect(parent(text.dates.title)).toBe(parent(text.quizzes.title));
    // Cada columna mide lo suyo, así que una tarjeta corta no se estira al alto de la de al lado
    expect(parent(text.quizzes.title)).not.toBe(parent(text.courses.title));
    cleanup();
    show(fakeApi(), catalog(null), {
      activity: () =>
        Promise.resolve({ ok: true, value: { minStudents: 5, calibrating: true, weeks: [] } }),
    });
    await screen.findByRole('region', { name: text.activity.title });
    expect(parent(text.dates.title)).toBe(parent(text.reviews.title));
    expect(parent(text.dates.title)).not.toBe(parent(text.courses.title));
    expect(parent(text.dates.title)).not.toBe(parent(text.quizzes.title));
  });

  it('cada examen lleva su día, y los cursos su cuenta, sus clases y sus accesos', async () => {
    show(
      fakeApi({
        ...withCourses(subject('a', 'draft'), subject('b', 'draft')),
        getSubject: vi.fn((id: string) =>
          Promise.resolve(tree(id === 'a' ? [lesson('1', 'published', 1)] : [])),
        ),
        listStudentDates: vi.fn(() =>
          Promise.resolve(
            ok({
              rows: [
                {
                  name: 'Alumna de prueba',
                  day: '2027-02-15',
                  kind: 'partial',
                  subjectId: 'a',
                  subjectTitle: 'Curso a',
                  note: '',
                },
              ],
              truncated: false,
            }),
          ),
        ),
      }),
    );
    const exams = within(await screen.findByRole('list', { name: text.dates.title }));
    expect(exams.getByRole('listitem')).toHaveTextContent('15 de febrero, Parcial de Curso a');
    expect(await screen.findByText(text.header.courses(2))).toBeVisible();
    const rows = within(screen.getByRole('list', { name: text.courses.title }));
    const [first, second] = rows.getAllByRole('listitem');
    expect(first).toHaveTextContent(text.courses.lessons(1));
    expect(second).toHaveTextContent(text.courses.noLessons);
    // Lo que les falta lo dice Por atender, y aquí no se repite
    expect(rows.queryByText(text.attend.noLessons)).toBeNull();
  });

  it('Por atender separa lo suyo de lo que espera al administrador, con un solo botón lleno', async () => {
    const api = fakeApi({
      ...withCourses(subject('a', 'published'), subject('b', 'draft'), subject('c', 'draft')),
      getSubject: vi.fn((id: string) =>
        Promise.resolve(
          id === 'a'
            ? tree([lesson('1', 'published', 0), lesson('2', 'pending', 1)])
            : id === 'b'
              ? fail('network')
              : tree([]),
        ),
      ),
    });
    show(api);
    const attend = card(text.attend.title);
    const mine = within(await attend.findByRole('list', { name: text.attend.listLabel }));
    expect(mine.getAllByRole('listitem')).toHaveLength(2);
    expect(attend.getByText(text.attend.count(2))).toBeInTheDocument();
    expect(
      mine.getByRole('link', {
        name: text.attend.actionFor(text.attend.upload, `${text.attend.noMaterial(1)}, Curso a`),
      }),
    ).toHaveAttribute('href', panelsLaneText.instructor.subjectPath('a'));
    expect(mine.queryByText(text.attend.addLessons)).toBeNull();
    expect(mine.getByRole('link', { name: text.attend.noLessons })).toHaveAttribute(
      'href',
      panelsLaneText.instructor.subjectPath('c'),
    );
    const waiting = within(attend.getByRole('list', { name: text.attend.waiting }));
    expect(waiting.getByText(text.attend.waitingLessons(1))).toBeVisible();
    expect(waiting.getByText(text.attend.noPrice)).toBeVisible();
    // Las clases de uno que no contesta no tumban la tarjeta, y se dice
    expect(attend.getByText(text.attend.unread('Curso b'))).toBeVisible();
  });

  it('un curso completo y con precio no pide nada', async () => {
    const api = fakeApi({
      ...withCourses(subject('a', 'published')),
      getSubject: vi.fn(() => Promise.resolve(tree([lesson('1', 'published', 2)]))),
    });
    show(api, catalog({ productId: 'p', priceMxn: 1, accessMonths: 1 }));
    expect(await card(text.attend.title).findByText(text.attend.empty)).toBeVisible();
    expect(await card(text.courses.title).findByRole('link', { name: 'Curso a' })).toHaveAttribute(
      'href',
      panelsLaneText.instructor.subjectPath('a'),
    );
  });

  it('las cifras dan lo que le toca y en cuánto cerró el mes anterior', async () => {
    const last = { ...month, month: '2027-01-01', orders: 9, grossMxn: 232, balanceMxn: 180 };
    const earningsByMonth = vi.fn(() => Promise.resolve(ok([month, last])));
    show(fakeApi({ earningsByMonth }));
    expect(await figures().findByText(formatMxn(90))).toBeVisible();
    expect(figures().getByText(text.figures.orders('febrero'))).toBeVisible();
    expect(figures().getByText(text.figures.closed('enero', '9'))).toBeVisible();
    expect(figures().getByText(text.figures.closed('enero', formatMxn(180)))).toBeVisible();
    expect(earningsByMonth).toHaveBeenCalledExactlyOnceWith(2);
    cleanup();
    // Con compras solo en el mes pasado, el que corre va en cero y no toma las cifras del otro
    show(fakeApi({ earningsByMonth: vi.fn(() => Promise.resolve(ok([last]))) }));
    expect(await figures().findByText(text.figures.closed('enero', '9'))).toBeVisible();
    expect(figures().getAllByText(formatMxn(0))).toHaveLength(2);
  });

  it('los primeros días del mes manda el que cerró, y el que corre va abajo', async () => {
    const last = { ...month, month: '2027-01-01', orders: 9, grossMxn: 232, balanceMxn: 180 };
    const early = new Date('2027-02-02T18:00:00Z');
    const withMonths = (...months: (typeof month)[]) =>
      fakeApi({ earningsByMonth: vi.fn(() => Promise.resolve(ok(months))) });
    show(withMonths(last), catalog(null), { now: early });
    expect(await figures().findByText(formatMxn(180))).toBeVisible();
    expect(figures().getByText(text.figures.orders('enero'))).toBeVisible();
    expect(figures().getByText(text.figures.balance('enero'))).toBeVisible();
    expect(figures().getByText(text.figures.running('febrero', '0'))).toBeVisible();
    expect(figures().getAllByText(text.figures.running('febrero', formatMxn(0)))).toHaveLength(2);
    // Ninguna cifra grande queda en cero
    expect(figures().queryByText(formatMxn(0))).toBeNull();
    cleanup();
    // Sin tasa de IVA en el mes que cerró, lo que le toca sigue pendiente y no se inventa
    show(withMonths({ ...last, ivaPct: null } as unknown as typeof month), catalog(null), {
      now: early,
    });
    expect(await figures().findByText(text.figures.pendingValue)).toBeVisible();
    cleanup();
    // Si el mes que cerró no tuvo compras, se queda el que corre
    show(withMonths({ ...last, orders: 0, grossMxn: 0, balanceMxn: 0 }), catalog(null), {
      now: early,
    });
    expect(await figures().findByText(text.figures.orders('febrero'))).toBeVisible();
  });

  it('cada cifra lleva a su apartado, y un renglón lleva a cambiar la sesión en vivo', async () => {
    writeStoredFlags({ courseReviews: true, studentDates: true, courseSupport: true });
    show(fakeApi({ earningsByMonth: vi.fn(() => Promise.resolve(ok([month]))) }));
    const href = (name: string) => figures().getByRole('link', { name }).getAttribute('href');
    await figures().findByText(formatMxn(90));
    expect(href(text.figures.students)).toBe('/instructor/alumnos');
    for (const name of [
      text.figures.orders('febrero'),
      text.figures.gross,
      text.figures.balance('febrero'),
    ])
      expect(href(name)).toBe('/instructor/ventas');
    const live = new RegExp(boardsText.instructor.tabs.support);
    expect(screen.getByRole('link', { name: live })).toHaveAttribute(
      'href',
      '/instructor/perfil?tab=seguimiento',
    );
    cleanup();
    // Sin la función prendida esa pestaña no existe, y el renglón tampoco
    writeStoredFlags({ courseReviews: true, studentDates: true, courseSupport: false });
    show();
    expect(screen.queryByRole('link', { name: live })).toBeNull();
  });

  it('sin la tasa de IVA o sin la función, lo que le toca se queda sin cifra', async () => {
    show(
      fakeApi({ earningsByMonth: vi.fn(() => Promise.resolve(ok([{ ...month, ivaPct: null }]))) }),
    );
    expect(await screen.findByText(text.figures.pending)).toBeVisible();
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
    expect(await screen.findByText(text.figures.onlyGross)).toBeVisible();
    expect(screen.getByText(formatMxn(116))).toBeVisible();
  });

  it('la gráfica no sale sin su función, y con ella muestra una medida a la vez', async () => {
    show();
    await card(text.courses.title).findByText(text.courses.empty);
    expect(screen.queryByRole('region', { name: text.activity.title })).toBeNull();
    cleanup();
    const missing = vi.fn(() => Promise.resolve({ ok: false as const, missing: true }));
    show(fakeApi(), catalog(null), { activity: missing });
    await waitFor(() => {
      expect(missing).toHaveBeenCalled();
    });
    await card(text.courses.title).findByText(text.courses.empty);
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: text.activity.title })).toBeNull();
    });
    cleanup();

    const weeks = [
      { weekStart: '2027-01-25', active: null, orders: 1 },
      { weekStart: '2027-02-01', active: null, orders: 2 },
    ];
    show(fakeApi(), catalog(null), {
      activity: () =>
        Promise.resolve({ ok: true, value: { minStudents: 5, calibrating: true, weeks } }),
    });
    const chart = within(await screen.findByRole('region', { name: text.activity.title }));
    // Un null no es un cero. Mientras calibra no se dibuja
    expect(await chart.findByText(text.activity.calibrating(5))).toBeVisible();
    await userEvent.setup().click(chart.getByRole('button', { name: text.activity.orders }));
    const last = text.activity.current(text.activity.week('1 de febrero', '7 de febrero'));
    expect(chart.getByRole('row', { name: new RegExp(last) })).toHaveTextContent(
      text.activity.ordersValue(2),
    );
  });

  it('la actividad conectada a la base sale con la función, no sale sin ella y una falla se puede reintentar', async () => {
    const weeks = [
      { weekStart: '2027-01-25', active: 6, orders: 0 },
      { weekStart: '2027-02-01', active: 9, orders: 2 },
    ];
    const withBase = (reply: InstructorResult<WeeklyActivity>) => {
      const loadActivity = vi.fn(() => Promise.resolve(reply));
      const { activity } = createInstructorHomeReaders({ api: fakeApi(), loadActivity });
      if (!activity) throw new Error('La actividad no quedó conectada');
      return { activity, loadActivity };
    };
    const value = { minStudents: 5, calibrating: false, weeks };
    show(fakeApi(), catalog(null), { activity: withBase(ok(value)).activity });
    const chart = within(await screen.findByRole('region', { name: text.activity.title }));
    const last = text.activity.current(text.activity.week('1 de febrero', '7 de febrero'));
    expect(await chart.findByRole('row', { name: new RegExp(last) })).toHaveTextContent(
      text.activity.activeValue(9),
    );
    cleanup();

    const old = withBase(fail('unknown', SERVER_UPDATE_NEEDED));
    expect(await old.activity()).toEqual({ ok: false, missing: true });
    show(fakeApi(), catalog(null), { activity: old.activity });
    await card(text.courses.title).findByText(text.courses.empty);
    await waitFor(() => {
      expect(old.loadActivity).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('region', { name: text.activity.title })).toBeNull();
    cleanup();

    const down = withBase(fail('network'));
    show(fakeApi(), catalog(null), { activity: down.activity });
    const failed = within(await screen.findByRole('region', { name: text.activity.title }));
    await userEvent
      .setup()
      .click(
        failed.getByRole('button', { name: panelFrameText.card.retryFor(text.activity.title) }),
      );
    await waitFor(() => {
      expect(down.loadActivity).toHaveBeenCalledTimes(2);
    });
  });

  it('con pocos intentos los cuestionarios siguen calibrando, y con suficientes dicen dónde peor les va', async () => {
    const quiz = {
      id: 'q',
      title: 'Uno',
      attempts: 2,
      lateAttempts: 0,
      calibrating: true,
      average: null as number | null,
    };
    const results = (quizzes: unknown[]) =>
      fakeApi({ listQuizResults: vi.fn(() => Promise.resolve(ok({ minAttempts: 5, quizzes }))) });
    show(results([quiz]));
    const quizzes = card(text.quizzes.title);
    expect(await quizzes.findByText(text.quizzes.attempts(2))).toBeVisible();
    expect(quizzes.getByRole('status')).toHaveTextContent(text.quizzes.unit);
    cleanup();
    show(
      results([
        { ...quiz, attempts: 6, calibrating: false, average: 80 },
        { ...quiz, id: 'r', title: 'Dos', attempts: 6, calibrating: false, average: 54 },
      ]),
    );
    const list = within(await screen.findByRole('list', { name: text.quizzes.title }));
    expect(list.getAllByRole('listitem')[0]).toHaveTextContent(`Dos${text.quizzes.average(54)}`);
  });

  it('una lectura caída se queda en su tarjeta y se puede reintentar', async () => {
    let down = true;
    show(
      fakeApi({
        listAllStudents: vi.fn(() =>
          down
            ? Promise.reject(new Error('sin red'))
            : Promise.resolve(ok({ rows: [], truncated: false })),
        ),
        listQuizResults: vi.fn(() => Promise.resolve(fail('invalid', SERVER_UPDATE_NEEDED))),
      }),
    );
    expect(await figures().findByRole('alert')).toBeVisible();
    expect(await card(text.quizzes.title).findByText(panelFrameText.card.missing)).toBeVisible();
    expect(await figures().findByText(text.figures.noSales)).toBeVisible();
    down = false;
    await userEvent.setup().click(
      figures().getByRole('button', {
        name: panelFrameText.card.retryFor(text.figures.students),
      }),
    );
    expect(await figures().findByText(text.figures.noStudents)).toBeVisible();
  });

  it('las reseñas van de la más nueva a la más vieja, y sin su bandera no salen', async () => {
    const api = fakeApi({
      ...withCourses(subject('a', 'published')),
      getSubject: vi.fn(() => Promise.resolve(tree([]))),
    });
    const review = (body: string, updatedAt: string) => ({
      rating: 4,
      body,
      updatedAt,
      displayName: 'Alumna de prueba',
    });
    show(api, catalog(null), {
      loadReviews: () =>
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
    });
    const list = await screen.findByRole('list', { name: text.reviews.title });
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Nueva');
    // Dice que aquí no se contestan y por dónde avisar de una
    expect(card(text.reviews.title).getByText(new RegExp(text.reviews.noReply))).toBeVisible();
    expect(
      card(text.reviews.title).getByRole('link', { name: text.reviews.report }),
    ).toHaveAttribute('href', '/ayuda#contacto');
    cleanup();
    writeStoredFlags({ courseReviews: false, studentDates: false, instructorProfiles: false });
    show();
    expect(screen.queryByRole('region', { name: text.reviews.title })).toBeNull();
    expect(screen.queryByRole('region', { name: text.dates.title })).toBeNull();
  });
});
