// @vitest-environment jsdom
// Tablero del Inicio del alumno de pregrado. Cada bloque con su carga, su vacío y su error, sin nube y sin que
// un fallo tumbe a los demás
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import type { MyCourseLessonsResult, MyOrder } from '@/data/catalog/myCourses';
import { presetFromRouteState } from '@/features/review/reviewPreset';
import type { LoadOrders } from '@/features/store/loaders';
import { recordLocalWatch } from '@/features/video/localWatch';
import { IDS, myCourses, NOW } from '@/features/store/testFixtures';
import { homeStudentLaneText } from '@/i18n/lanes/homeStudent';
import { StudentBoard, type StudentBoardProps } from './StudentBoard';

afterEach(() => {
  cleanup();
  localStorage.clear();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

const text = homeStudentLaneText;
const ok = (endsAt?: string) => () =>
  Promise.resolve<MyCourseLessonsResult>({ ok: true, courses: myCourses(endsAt) });
const fails = (reason: 'unauthorized' | 'device' | 'failed') => () =>
  Promise.resolve<MyCourseLessonsResult>({ ok: false, reason });
const NO_REVIEWS = {};
const noSupport = () => Promise.resolve({ ok: true as const, subjects: [] });
const support: MySubjectSupport = {
  subjectId: IDS.subject,
  subjectSlug: 'materia-de-prueba',
  subjectTitle: 'Materia de prueba',
  instructorName: 'Instructor Prueba',
  instructorCredential: null,
  coveragePct: 100,
  liveThresholdPct: 50,
  tier: 'group',
  whatsapp: '+5210000000000',
  replyHoursMin: 1,
  replyHoursMax: 4,
  serviceHours: null,
  liveUrl: 'https://meet.example/abc',
  liveSlot: { weekday: 1, time: '20:00', minutes: 60 },
  hasLive: true,
  groupMax: 5,
  group: null,
};
const COUNTS = { cards: 80, decks: 1, outlines: 20, outlineSubjects: 5 };

function board(props: Partial<StudentBoardProps> = {}) {
  return render(
    <MemoryRouter>
      <StudentBoard
        review={{ due: 12, mix: null, time: null }}
        totals={{ streakDays: 4, cards: 320, minutes: 95 }}
        scheduled={NO_REVIEWS}
        counts={COUNTS}
        today="2027-01-15"
        loadSupport={noSupport}
        loadCourseLessons={ok('2027-01-25T18:00:00Z')}
        now={() => NOW}
        {...props}
      />
    </MemoryRouter>,
  );
}

const region = (name: string) => screen.getByRole('region', { name });
const ownDate = {
  id: 'fecha-1',
  kind: 'partial' as const,
  subjectId: IDS.subject,
  subjectTitle: 'Bioquímica',
  day: '2027-01-20',
  title: '',
  note: 'Temas 1 a 4',
  startsAt: null,
  endsAt: null,
  color: null,
  isPrivate: true,
  doneAt: null,
};
const ownDate2 = { ...ownDate, id: 'fecha-3', day: '2027-04-08' };

describe('Inicio del alumno, tablero', () => {
  it('muestra los bloques en orden y sin h1, con el día, lo que lleva y el reloj si hay uno', async () => {
    board({ focusTimer: <p>Pomodoro</p> });
    await screen.findByRole('link', { name: /Continuar clase/ });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      text.classes.title,
      text.study.title,
      text.courses.title,
      text.dates.title,
    ]);
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getByText('Pomodoro')).toBeVisible();
    const day = within(region(text.today.label));
    expect(day.getByText('Viernes 15 de enero')).toBeVisible();
    const stats = within(day.getByRole('list', { name: text.today.stats })).getAllByRole('link');
    expect(stats.map((link) => link.textContent)).toEqual([
      '4 días seguidos de estudio',
      '320 tarjetas repasadas en total',
      '95 minutos de repaso y Pomodoro en total',
    ]);
    for (const link of stats) expect(link).toHaveAttribute('href', '/progreso');
  });

  it('Sigue donde te quedaste lleva a la clase en que va, con su avance y la que sigue', async () => {
    board();
    const link = await screen.findByRole('link', { name: /Continuar clase/ });
    const block = region(text.classes.title);
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson1}`);
    const card = within(block).getByRole('article', { name: 'Clase uno' });
    expect(within(card).getByText('Materia de prueba')).toBeVisible();
    expect(within(card).getByRole('progressbar', { name: /Clase uno, visto 50 %/ })).toBeVisible();
    expect(within(card).getByRole('link', { name: 'Después sigue Clase dos' })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson2}`,
    );
    expect(within(card).getByText('Visto 50 %')).toBeVisible();
    const courses = within(region(text.courses.title));
    expect(courses.getByRole('link', { name: /Ver todos tus cursos/ })).toHaveAttribute(
      'href',
      '/mis-cursos',
    );
    expect(
      courses.getByRole('img', { name: /^Materia de prueba, \d+ % visto de lo comprado$/ }),
    ).toBeVisible();
    expect(courses.getByRole('link', { name: 'Sigue Clase uno' })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson1}`,
    );
  });

  it('una clase sin dato de avance dice que todavía no la empiezas', async () => {
    const data = myCourses();
    const first = data.subjects[0]?.blocks[0]?.lessons[0];
    if (first) first.watchedPercent = null;
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    await screen.findByRole('link', { name: /Empezar clase/ });
    expect(screen.getByText(text.classes.notStarted)).toBeVisible();
  });

  it('con cero visto dice lo mismo que sin empezar, y no que sigas donde te quedaste', async () => {
    const data = myCourses();
    const first = data.subjects[0]?.blocks[0]?.lessons[0];
    if (first) first.watchedPercent = 0;
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    await screen.findByRole('link', { name: /Empezar clase/ });
    expect(region(text.classes.freshTitle)).toBeVisible();
    expect(screen.getByText(text.classes.notStarted)).toBeVisible();
  });

  it('la invitación va antes de Lo que sigue', async () => {
    board({ invite: <p>Invitación</p> });
    const invite = await screen.findByText('Invitación');
    await screen.findByRole('link', { name: /(Empezar|Continuar) clase/ });
    // Es el mismo nodo, así que no se vuelve a montar cuando llegan los cursos
    expect(screen.getByText('Invitación')).toBe(invite);
    const dates = region(text.dates.title);
    expect(invite.compareDocumentPosition(dates)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('vuelve a la última clase abierta si no está terminada', async () => {
    board({ lastLessonId: IDS.lesson2 });
    const link = await screen.findByRole('link', { name: /Empezar clase/ });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson2}`);
  });

  it('lo visto en este dispositivo completa el avance cuando el servidor no lo tiene', async () => {
    const viewer = 'alumno-de-prueba';
    usePreferences.setState({ sessionUserId: viewer });
    recordLocalWatch(viewer, IDS.lesson1, 1, 590, 600);
    board();
    // La primera ya está vista aquí, así que sigue la segunda, que todavía no empieza
    const link = await screen.findByRole('link', { name: /Empezar clase/ });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson2}`);
  });

  it('Tu repaso de hoy dice las tarjetas, de qué tipo son y cuánto toman, y lleva a los mazos', async () => {
    board({
      review: {
        due: 12,
        mix: { new: 5, learning: 3, review: 4 },
        time: { minutes: 6, measured: false },
      },
    });
    const block = within(region(text.study.title));
    expect(block.getByText('12')).toBeVisible();
    expect(block.getByText('tarjetas te tocan hoy')).toBeVisible();
    expect(block.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '5 Nuevas',
      '3 Por aprender',
      '4 Por repasar',
    ]);
    expect(block.getByRole('link', { name: 'Repasar 12 tarjetas' })).toHaveAttribute(
      'href',
      '/repasar',
    );
    expect(block.getByText(/6 min/)).toBeVisible();
    expect(block.getByText('80 tarjetas en 1 mazo')).toBeVisible();
    expect(block.getByRole('link', { name: text.study.decks.cta })).toHaveAttribute(
      'href',
      '/mazos',
    );
    const lesson = within(await screen.findByRole('article', { name: 'Clase uno' }));
    expect(lesson.getByText('20 temas de 5 asignaturas')).toBeVisible();
    expect(lesson.getByRole('link', { name: text.study.outlines.cta })).toHaveAttribute(
      'href',
      '/apuntes',
    );
  });

  it('sin repasos, mazos ni apuntes lo dice, y con uno usa el singular', async () => {
    board({
      review: { due: 0, mix: null, time: null },
      counts: { cards: 0, decks: 0, outlines: 0, outlineSubjects: 0 },
    });
    expect(screen.getByText(text.study.review.noCards)).toBeVisible();
    expect(screen.getByText('Todavía no tienes mazos')).toBeVisible();
    expect(screen.getByRole('link', { name: text.study.review.start })).toBeVisible();
    expect(await screen.findByRole('link', { name: text.study.outlines.ctaFirst })).toBeVisible();
    cleanup();
    board({ review: { due: 0, mix: null, time: null } });
    expect(screen.getByText(text.study.review.none)).toBeVisible();
    cleanup();
    board({
      review: { due: 1, mix: null, time: null },
      counts: { cards: 1, decks: 2, outlines: 1, outlineSubjects: 0 },
    });
    expect(screen.getByText('tarjeta te toca hoy')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Repasar 1 tarjeta' })).toBeVisible();
    expect(screen.getByText('1 tarjeta en 2 mazos')).toBeVisible();
    expect(await screen.findByText('1 tema')).toBeVisible();
  });

  it('Lo que sigue avisa el vencimiento cercano, cuánto falta y a dónde ir, sin repetirlo en la lista', async () => {
    board();
    const block = within(region(text.dates.title));
    const what = await block.findByText('Vence tu acceso a Materia de prueba');
    expect(what).toBeVisible();
    const notice = what.closest('p');
    expect(notice).toHaveTextContent('el 25 de enero de 2027.');
    expect(notice).toHaveTextContent('Faltan 10 días');
    // No ofrece renovar, que el servidor no deja con el acceso vigente
    expect(notice).toHaveTextContent(text.dates.buyAgain);
    expect(notice).not.toHaveTextContent(/Renovar|Renueva/);
    expect(
      block.getByRole('link', { name: text.dates.seeCourseFor('Materia de prueba') }),
    ).toHaveAttribute('href', '/cursos/materia-de-prueba');
    expect(block.queryByRole('list', { name: text.dates.listLabel })).toBeNull();
    expect(block.getByRole('link', { name: text.dates.seeAll })).toHaveAttribute(
      'href',
      '/calendario',
    );
  });

  it('las fechas del alumno, la sesión en vivo y el día más cargado van en una lista por día', async () => {
    board({
      ownDates: { dates: [ownDate], loading: false, failed: false, retry: vi.fn() },
      loadCourseLessons: ok('2027-06-25T18:00:00Z'),
      loadSupport: () => Promise.resolve({ ok: true, subjects: [support] }),
      scheduled: { '2027-01-16': 3, '2027-01-19': 8 },
    });
    await screen.findByRole('link', { name: /Continuar clase/ });
    const list = within(region(text.dates.title)).getByRole('list', { name: text.dates.listLabel });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent('Sesión en vivo de Materia de prueba18 de enero de 2027');
    expect(rows[1]).toHaveTextContent('Tu día más cargado de repasos19 de enero de 2027');
    expect(rows[1]).toHaveTextContent('8 repasos ya programados');
    expect(rows[2]).toHaveTextContent(
      'ene20Parcial de Bioquímica20 de enero de 2027Miércoles, faltan 5 díasTemas 1 a 4',
    );
    expect(rows[3]).toHaveTextContent(
      'Vence tu acceso a Materia de prueba25 de junio de 2027Viernes, faltan 161 días',
    );
    // El vencimiento lejano lleva a su curso en el teléfono. En computadora la lista no se ve y no toma el foco
    const course = within(list).getByRole('link', {
      name: text.dates.seeCourseFor('Materia de prueba'),
    });
    expect(course).toHaveAttribute('href', '/cursos/materia-de-prueba');
    expect(course).toHaveClass('lg:hidden');
    // La línea de semanas es el dibujo de lo mismo, así que el lector de pantalla no la oye
    expect(document.querySelector('[data-timeline]')).toHaveAttribute('aria-hidden', 'true');
    // Con sesión en vivo, el siguiente evento es esa, con su enlace para entrar
    expect(
      screen.getAllByRole('link').some((link) => link.getAttribute('href') === support.liveUrl),
    ).toBe(true);
    expect(screen.getByText('Faltan 5 días para tu parcial de Bioquímica')).toBeVisible();
  });

  it('la línea lleva una barra por fecha con cuánto falta y su nota, y lo demás va en Más adelante', async () => {
    const far = { ...ownDate, id: 'fecha-2', day: '2027-03-12', note: 'Todo el curso' };
    board({
      ownDates: { dates: [ownDate, far], loading: false, failed: false, retry: vi.fn() },
      loadCourseLessons: ok('2027-06-25T18:00:00Z'),
      loadSupport: () => Promise.resolve({ ok: true, subjects: [support] }),
      scheduled: { '2027-01-19': 8 },
    });
    await screen.findByRole('link', { name: /Continuar clase/ });
    const line = document.querySelector<HTMLElement>('[data-timeline]');
    if (!line) throw new Error('sin línea');
    expect(line.querySelectorAll('[data-bar]')).toHaveLength(1);
    expect(within(line).getByText('miércoles 20, faltan 5 días')).toBeInTheDocument();
    expect(within(line).getByText('Temas 1 a 4')).toBeInTheDocument();
    // Lunes 18 y 25 de enero y 1 de febrero. El del 11 ya pasó
    expect(within(line).getAllByTitle('Sesión en vivo de Materia de prueba')).toHaveLength(3);
    expect(within(line).getByText(text.dates.later)).toBeInTheDocument();
    const later = [...line.querySelectorAll('[data-later]')].map((row) => row.textContent);
    expect(later).toEqual([
      'Parcial de Bioquímica, 12 de marzo, faltan 56 díasTodo el curso',
      'Fin de acceso a Materia de prueba, 25 de junio, faltan 161 días',
    ]);
  });

  it('una palabra larga del título y una cifra grande se parten en vez de ensanchar la página', async () => {
    board({ totals: { streakDays: 4, cards: 12_345, minutes: 95 } });
    // jsdom no mide, así que se fija la clase
    expect(await screen.findByRole('heading', { level: 3, name: 'Clase uno' })).toHaveClass(
      'break-words',
      'max-sm:hyphens-auto',
    );
    expect(screen.getByText('12,345')).toHaveClass('min-w-0', 'break-words');
  });

  it('en el teléfono el avance y los botones van a todo el ancho, y a 1024 el cuadro se angosta', async () => {
    const data = myCourses();
    const lesson = data.subjects[0]?.blocks[0]?.lessons[0];
    if (lesson) lesson.watchedPercent = null;
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    const card = await screen.findByRole('article', { name: 'Clase uno' });
    expect(card.firstElementChild).toHaveClass('sm:w-44', 'lg:w-24', 'xl:w-36');
    const actions = card.querySelector<HTMLElement>('[data-class-actions]');
    if (!actions) throw new Error('sin acciones');
    expect(actions).toHaveClass('max-sm:col-span-2');
    expect(within(actions).getByRole('link', { name: /Empezar clase/ })).toBeVisible();
    const bar = within(actions).getByRole('progressbar');
    expect(bar).toHaveClass('min-w-24');
    expect(bar.parentElement).toHaveClass('flex-wrap');
    expect(within(actions).getByText(text.classes.notStarted)).toBeVisible();
  });

  it('la semana que cruza de mes va con los meses cortos y el nombre de la fila cabe en dos renglones', () => {
    board({
      today: '2027-03-31',
      ownDates: { dates: [ownDate2], loading: false, failed: false, retry: vi.fn() },
    });
    const line = document.querySelector<HTMLElement>('[data-timeline]');
    if (!line) throw new Error('sin línea');
    expect(within(line).getByText('29 mar al 4 abr')).toBeInTheDocument();
    expect(within(line).getByText('19 al 25 abr')).toBeInTheDocument();
    expect(within(line).getByText('Parcial de Bioquímica')).toHaveClass('line-clamp-2');
  });

  it('sin sesión en vivo, el siguiente evento es la próxima fecha del alumno', async () => {
    board({ ownDates: { dates: [ownDate], loading: false, failed: false, retry: vi.fn() } });
    const event = within(await screen.findByRole('region', { name: 'Parcial de Bioquímica' }));
    expect(event.getByText('Miércoles, faltan 5 días')).toBeVisible();
    expect(event.getByText('ene')).toBeVisible();
    expect(event.getByText('Temas 1 a 4')).toBeVisible();
    expect(event.getByText(text.event.label)).toBeVisible();
    // En computadora el renglón del día no repite el examen que ya va en la tarjeta. En el teléfono va junto a la fecha, y la
    // que no sale es la tarjeta, que ahí queda muy abajo
    const pill = screen.getByText(/para tu parcial de Bioquímica/).closest('[data-exam]');
    expect(pill).toHaveClass('lg:hidden');
    expect(screen.getByRole('region', { name: 'Parcial de Bioquímica' })).toHaveClass(
      'max-lg:hidden',
    );
    expect(event.getByRole('link', { name: text.event.seeCalendar })).toHaveAttribute(
      'href',
      '/calendario',
    );
  });

  it('el parcial cercano va junto a la fecha, en pastel y con su botón al Calendario', async () => {
    board({
      ownDates: { dates: [ownDate], loading: false, failed: false, retry: vi.fn() },
      loadSupport: () => Promise.resolve({ ok: true, subjects: [support] }),
    });
    await screen.findByRole('link', { name: /Continuar clase/ });
    const day = within(region(text.today.label));
    const pill = day
      .getByText('Faltan 5 días para tu parcial de Bioquímica')
      .closest('[data-exam]');
    expect(pill).toHaveClass('bg-primary-soft');
    // Con sesión en vivo la tarjeta es otra, así que el parcial se ve en cualquier ancho
    expect(pill).not.toHaveClass('lg:hidden');
    expect(day.getByRole('link', { name: text.today.examCta })).toHaveAttribute(
      'href',
      '/calendario',
    );
  });

  it('un examen con título propio se dice aparte, y lo que tiene hora la lleva', async () => {
    board({
      ownDates: {
        dates: [{ ...ownDate, title: 'Enzimas y cinética', startsAt: '09:00', endsAt: '11:00' }],
        loading: false,
        failed: false,
        retry: vi.fn(),
      },
    });
    await screen.findByRole('link', { name: /Continuar clase/ });
    expect(
      screen.getByText('Faltan 5 días para tu examen, Enzimas y cinética'),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/faltan 5 días, 9 a 11 a\. m\.$/).length).toBeGreaterThan(1);
  });

  it('sin examen cerca no hay renglón ni botón al Calendario junto a la fecha', async () => {
    board();
    await screen.findByRole('link', { name: /Continuar clase/ });
    expect(document.querySelector('[data-exam]')).toBeNull();
    expect(
      within(region(text.today.label)).queryByRole('link', { name: text.today.examCta }),
    ).toBeNull();
  });

  it('junto a la sesión en vivo, que es más alta, los cursos se reparten el alto', async () => {
    const list = () => within(region(text.courses.title)).getByRole('list');
    board({ loadSupport: () => Promise.resolve({ ok: true as const, subjects: [support] }) });
    await screen.findByRole('link', { name: /Continuar clase/ });
    expect(list()).toHaveClass('lg:flex-1', 'lg:content-evenly');
    cleanup();
    board();
    await screen.findByRole('link', { name: /Continuar clase/ });
    expect(list()).not.toHaveClass('lg:flex-1');
  });

  it('en el teléfono la sesión en vivo de hoy o de mañana sube hasta arriba, y otros días no cambia nada', async () => {
    const live = { loadSupport: () => Promise.resolve({ ok: true as const, subjects: [support] }) };
    const liveCard = () =>
      screen
        .getAllByRole('link')
        .find((link) => link.getAttribute('href') === support.liveUrl)
        ?.closest('section');
    // Un domingo, con la sesión el lunes
    board({ ...live, today: '2027-01-17' });
    await screen.findByRole('link', { name: /Continuar clase/ });
    const card = liveCard();
    expect(card).toHaveClass('max-lg:-order-1');
    expect(card?.parentElement).toHaveClass('max-lg:contents');
    expect(region(text.today.label)).toHaveClass('max-lg:-order-2');
    expect(region(text.dates.title)).toHaveClass('max-lg:order-last');
    cleanup();
    // El viernes faltan tres días
    board(live);
    await screen.findByRole('link', { name: /Continuar clase/ });
    const far = liveCard();
    expect(far).toBeDefined();
    expect(far).not.toHaveClass('max-lg:-order-1');
    expect(far?.parentElement).not.toHaveClass('max-lg:contents');
    expect(region(text.dates.title)).not.toHaveClass('max-lg:order-last');
  });

  it('Repasar pide empezar ya con las de hoy de todos los mazos, y sin tarjetas solo abre Repasar', async () => {
    const press = async (due: number, name: string | RegExp) => {
      const router = createMemoryRouter(
        [
          {
            path: '/',
            element: (
              <StudentBoard
                review={{ due, mix: null, time: null }}
                totals={{ streakDays: 0, cards: 0, minutes: 0 }}
                scheduled={NO_REVIEWS}
                counts={COUNTS}
                today="2027-01-15"
                loadSupport={noSupport}
                loadCourseLessons={ok()}
                now={() => NOW}
              />
            ),
          },
          { path: '/repasar', element: <p>Repasar</p> },
        ],
        { initialEntries: ['/'] },
      );
      render(<RouterProvider router={router} />);
      fireEvent.click(await within(region(text.study.title)).findByRole('link', { name }));
      await screen.findByText('Repasar');
      cleanup();
      return presetFromRouteState(router.state.location.state);
    };
    expect(await press(12, 'Repasar 12 tarjetas')).toEqual({
      mode: 'today',
      unitId: null,
      start: true,
    });
    expect(await press(0, text.study.review.start)).toBeNull();
  });

  it('si el seguimiento no carga, Inicio sigue igual y sin avisos', async () => {
    board({ loadSupport: () => Promise.reject(new Error('sin red')) });
    expect(await screen.findByRole('link', { name: /Continuar clase/ })).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sin fechas dice qué saldrá ahí, y si el calendario falla lo avisa y se reintenta', async () => {
    const none = () => Promise.resolve({ ok: true as const, courses: { subjects: [] } });
    board({ loadCourseLessons: none });
    expect(await screen.findByText(text.dates.emptyExpiry)).toBeVisible();
    cleanup();
    const retry = vi.fn();
    board({
      loadCourseLessons: none,
      ownDates: { dates: [], loading: false, failed: false, retry },
    });
    expect(await screen.findByText(text.dates.empty)).toBeVisible();
    cleanup();
    board({
      loadCourseLessons: none,
      ownDates: { dates: [], loading: false, failed: true, retry },
    });
    const block = within(region(text.dates.title));
    expect(await block.findByRole('alert')).toHaveTextContent(text.dates.failed);
    fireEvent.click(block.getByRole('button', { name: text.retry }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('sin cursos invita al catálogo y no enlaza a Mis cursos', async () => {
    board({
      loadCourseLessons: () => Promise.resolve({ ok: true, courses: { subjects: [] } }),
    });
    const block = within(region(text.classes.title));
    expect(await block.findByText(text.classes.emptyTitle)).toBeVisible();
    expect(block.getByRole('link', { name: text.classes.emptyCta })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(screen.queryByRole('link', { name: /Ver todos tus cursos/ })).toBeNull();
    expect(block.getByRole('link', { name: text.meanwhile.cards })).toHaveAttribute(
      'href',
      '/mazos',
    );
    // Sin la bandera de fechas no se ofrece lo que no puede hacer
    expect(block.queryByRole('link', { name: text.meanwhile.dates })).toBeNull();
  });

  describe('con un pago en espera', () => {
    const noCourses = () =>
      Promise.resolve<MyCourseLessonsResult>({ ok: true, courses: { subjects: [] } });
    const slip: MyOrder = {
      id: 'orden-1',
      productId: IDS.subject,
      kind: 'subject',
      title: 'Materia de prueba',
      listPriceMxn: 100,
      creditsAppliedMxn: 0,
      chargedMxn: 100,
      method: 'oxxo',
      status: 'pending',
      createdAt: '2027-01-14T12:00:00Z',
      paidAt: null,
      expiresAt: '2027-01-17T12:00:00Z',
    };
    const purchases = { name: text.classes.pendingCta };

    it('sin cursos lo dice y lleva a Mis compras', async () => {
      board({
        loadCourseLessons: noCourses,
        loadOrders: () => Promise.resolve({ ok: true, orders: [slip] }),
      });
      expect(await screen.findByText(text.classes.pendingPayment)).toBeVisible();
      const block = within(region(text.classes.emptyTitle));
      expect(block.getByRole('link', purchases)).toHaveAttribute('href', '/cuenta/compras');
      expect(block.getByRole('link', { name: text.classes.emptyCta })).toBeVisible();
    });

    it.each<[string, LoadOrders]>([
      ['no hay compras', () => Promise.resolve({ ok: true, orders: [] })],
      [
        'la compra ya no espera pago',
        () =>
          Promise.resolve({
            ok: true,
            orders: [
              { ...slip, status: 'expired' },
              // Con tarjeta y pendiente es que no terminó de pagar
              { ...slip, id: 'orden-2', method: 'card' },
            ],
          }),
      ],
      ['la lectura falla', () => Promise.resolve({ ok: false, reason: 'failed' })],
      ['la lectura truena', () => Promise.reject(new Error('red'))],
    ])('no dice nada cuando %s, y la tarjeta queda igual', async (_case, load) => {
      const loadOrders = vi.fn(load);
      board({ loadCourseLessons: noCourses, loadOrders });
      expect(await screen.findByText(text.classes.emptyTitle)).toBeVisible();
      await waitFor(() => {
        expect(loadOrders).toHaveBeenCalledOnce();
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.queryByText(text.classes.pendingPayment)).toBeNull();
      expect(screen.queryByRole('link', purchases)).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByRole('link', { name: text.classes.emptyCta })).toBeVisible();
    });

    it('con cursos, sin sesión o con error no pide las compras', async () => {
      const loadOrders = vi.fn<LoadOrders>(() => Promise.resolve({ ok: true, orders: [slip] }));
      board({ loadOrders });
      await screen.findByRole('link', { name: /Continuar clase/ });
      cleanup();
      board({ loadOrders, loadCourseLessons: fails('unauthorized') });
      await screen.findByText(text.classes.emptyTitle);
      cleanup();
      board({ loadOrders, loadCourseLessons: fails('failed') });
      await screen.findByText(text.classes.errorTitle);
      expect(loadOrders).not.toHaveBeenCalled();
    });
  });

  it('a quien da cursos y no ha comprado ninguno le ofrece primero su panel', async () => {
    usePreferences.setState({ role: 'instructor' });
    board({
      loadCourseLessons: () => Promise.resolve({ ok: true, courses: { subjects: [] } }),
    });
    const block = within(await screen.findByRole('region', { name: text.classes.teacherTitle }));
    const panel = block.getByRole('link', { name: text.classes.teacherCta });
    const store = block.getByRole('link', { name: text.classes.emptyCta });
    expect(panel).toHaveAttribute('href', '/instructor');
    expect(store).toHaveAttribute('href', '/cursos');
    // El catálogo queda de segundo
    expect(panel.compareDocumentPosition(store)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.queryByText(text.classes.emptyTitle)).toBeNull();
  });

  it('con todas las clases vistas o marcadas lo celebra y manda al catálogo', async () => {
    const data = myCourses();
    const [first, second] = data.subjects[0]?.blocks[0]?.lessons ?? [];
    if (!first || !second) throw new Error('fixture');
    first.watchedPercent = 90;
    second.watchedPercent = null;
    second.seenMarked = true;
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    expect(await screen.findByText(text.classes.doneTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.courses.seeAll })).toHaveAttribute(
      'href',
      '/mis-cursos',
    );
  });

  it('sin sesión de la nube nada se rompe y Tu repaso de hoy queda', async () => {
    board({ loadCourseLessons: fails('unauthorized') });
    expect(await screen.findByText(text.classes.emptyTitle)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('link', { name: /^Repasar/ })).toBeVisible();
  });

  it('en otro dispositivo manda a Dispositivos', async () => {
    board({ loadCourseLessons: fails('device') });
    expect(await screen.findByText(text.classes.deviceTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.classes.deviceCta })).toBeVisible();
  });

  it('un fallo de los cursos avisa en su bloque, deja lo demás y se reintenta', async () => {
    const load = vi
      .fn<() => Promise<MyCourseLessonsResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValue({ ok: true, courses: myCourses() });
    board({ loadCourseLessons: load });
    const block = within(region(text.classes.title));
    expect(await block.findByRole('alert')).toHaveTextContent(text.classes.errorTitle);
    expect(screen.getByRole('link', { name: /^Repasar/ })).toBeVisible();
    fireEvent.click(block.getByRole('button', { name: text.retry }));
    expect(await screen.findByRole('link', { name: /Continuar clase/ })).toBeVisible();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('mientras carga muestra esqueletos con su aviso', () => {
    board({ loadCourseLessons: () => new Promise(() => undefined) });
    expect(screen.getAllByText(text.loading).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('link', { name: /Continuar clase/ })).toBeNull();
  });
});
