// @vitest-environment jsdom
// Tablero del Inicio del alumno de pregrado. Cada bloque con su carga, su vacío y su error, sin nube y sin
// que un fallo tumbe a los demás
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import type { MyCourseLessonsResult } from '@/data/catalog/myCourses';
import { recordLocalWatch } from '@/features/video/localWatch';
import { OTHER, TWO_SUBJECTS } from '@/features/catalog/testCatalog';
import { accessEntry, IDS, myCourses, NOW } from '@/features/store/testFixtures';
import { t } from '@/i18n/es-MX';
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
const catalog = () => Promise.resolve({ ok: true as const, catalog: TWO_SUBJECTS });
const access =
  (rows = [accessEntry({ scope: 'block', blockId: IDS.block1 })]) =>
  () =>
    Promise.resolve({ ok: true as const, access: rows });

const cardsReady = { scheduled: 40, dueToday: 12, dueTomorrow: 20 };
const STATS = {
  activeDays: 4,
  studiedToday: false,
  weekMinutes: 95,
  // El lunes 11 de enero de 2027 a las 4 a. m. de la Ciudad de México. NOW es el viernes de esa semana
  weekStartsAt: Date.parse('2027-01-11T10:00:00Z'),
  weekQuizzes: 0,
  cardsActive: 40,
  cardsUpToDate: 28,
  cardsDue: 12,
};

function board(props: Partial<StudentBoardProps> = {}) {
  return render(
    <MemoryRouter>
      <StudentBoard
        dueCards={12}
        cards={cardsReady}
        stats={STATS}
        heatmap={<p>Mapa de actividad</p>}
        loadCourseLessons={ok('2027-01-25T12:00:00Z')}
        loadCatalog={catalog}
        loadAccess={access()}
        now={() => NOW}
        {...props}
      />
    </MemoryRouter>,
  );
}

const group = (name: string) => screen.getByRole('region', { name });

/** Abre el panel con ese título, si está cerrado, y devuelve su caja */
async function panel(name: string): Promise<HTMLElement> {
  const button = await screen.findByRole('button', { name });
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button);
  const box = button.closest<HTMLElement>('[data-panel]');
  if (!box) throw new Error(`sin panel ${name}`);
  return box;
}

describe('Inicio del alumno, tablero', () => {
  it('muestra los bloques en orden y el mapa plegado al final, sin h1', async () => {
    board();
    await screen.findByRole('link', { name: /Continuar clase/ });
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titles.slice(0, 4)).toEqual([
      text.indicators.title,
      text.continue.title,
      text.review.title,
      text.tools.title,
    ]);
    const panels = screen.getByRole('group', { name: text.panels.label });
    expect(
      within(panels)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-expanded')),
    ).toEqual(['false', 'false', 'false', 'false']);
    for (const name of [
      text.panels.next.title,
      text.panels.courses.title,
      text.panels.recommended.title,
      text.panels.year.title,
    ]) {
      expect(within(panels).getByRole('button', { name })).toBeVisible();
    }
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    // El año de estudio se baja al abrir su panel
    expect(screen.queryByText('Mapa de actividad')).toBeNull();
    within(await panel(text.panels.year.title)).getByText('Mapa de actividad');
  });

  it('los indicadores dicen días de estudio, estudio de la semana, clases vistas y tarjetas al día', async () => {
    board();
    const region = group(text.indicators.title);
    expect(within(region).getByText('4 de 7')).toBeVisible();
    expect(within(region).getByText(text.indicators.daysPending)).toBeVisible();
    expect(within(region).getByText('1 h 35 min')).toBeVisible();
    expect(await within(region).findByText('0 de 2')).toBeVisible();
    expect(within(region).getByText('28 de 40')).toBeVisible();
    expect(within(region).getByText(text.indicators.cardsHint(12))).toBeVisible();
    // Sin clases ni cuestionarios esta semana queda la frase de siempre
    expect(within(region).getByText('Repasos y Pomodoro desde el lunes')).toBeVisible();
  });

  it('Estudio esta semana suma las clases con reproducción y los cuestionarios enviados desde el lunes', async () => {
    const data = myCourses();
    const [first, second] = data.subjects[0]?.blocks[0]?.lessons ?? [];
    if (!first || !second) throw new Error('fixture');
    // La primera se vio el martes. La segunda se vio el viernes anterior, así que no es de esta semana
    first.lastWatchedAt = '2027-01-12T18:00:00Z';
    second.watchedSeconds = 120;
    second.lastWatchedAt = '2027-01-08T18:00:00Z';
    board({
      stats: { ...STATS, weekQuizzes: 2 },
      loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }),
    });
    const region = group(text.indicators.title);
    expect(within(region).getByText('1 h 35 min')).toBeVisible();
    expect(
      await within(region).findByText('Repasos y Pomodoro, más 1 clase y 2 cuestionarios'),
    ).toBeVisible();
  });

  it('una clase con menos de un minuto visto no cuenta para la semana', async () => {
    const data = myCourses();
    const first = data.subjects[0]?.blocks[0]?.lessons[0];
    if (!first) throw new Error('fixture');
    first.watchedSeconds = 30;
    first.lastWatchedAt = '2027-01-14T18:00:00Z';
    board({
      stats: { ...STATS, weekQuizzes: 1 },
      loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }),
    });
    await screen.findByRole('link', { name: /Continuar clase/ });
    expect(
      within(group(text.indicators.title)).getByText('Repasos y Pomodoro, más 1 cuestionario'),
    ).toBeVisible();
  });

  it('el kit de estudio enlaza al repaso, los mazos, el calendario y el progreso', async () => {
    board();
    const region = group(text.tools.title);
    expect(
      within(region).getByRole('link', { name: new RegExp(text.tools.review.name) }),
    ).toHaveAttribute('href', '/repasar');
    expect(
      within(region).getByRole('link', { name: new RegExp(text.tools.progress.name) }),
    ).toHaveAttribute('href', '/progreso');
    await screen.findByRole('link', { name: /Continuar clase/ });
  });

  it('Continuar lleva a la clase en que va, con su avance', async () => {
    board();
    const link = await screen.findByRole('link', { name: /Continuar clase/ });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson1}`);
    const region = group(text.continue.title);
    expect(within(region).getByRole('heading', { level: 3, name: 'Clase uno' })).toBeVisible();
    expect(within(region).getByText('Materia de prueba, Bloque uno')).toBeVisible();
    expect(
      within(region).getByRole('progressbar', { name: /Clase uno, visto 50 %/ }),
    ).toBeVisible();
  });

  it('una clase sin dato de avance dice que todavía no la empiezas', async () => {
    const data = myCourses();
    const first = data.subjects[0]?.blocks[0]?.lessons[0];
    if (first) first.watchedPercent = null;
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    await screen.findByRole('link', { name: /Continuar clase/ });
    expect(screen.getByText(text.continue.notStarted)).toBeVisible();
  });

  it('una clase vista al 90 % ya cuenta como vista y Continuar pasa a la siguiente', async () => {
    const data = myCourses();
    const first = data.subjects[0]?.blocks[0]?.lessons[0];
    if (first) first.watchedPercent = 90;
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    const link = await screen.findByRole('link', { name: /Continuar clase/ });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson2}`);
    expect(await within(group(text.indicators.title)).findByText('1 de 2')).toBeVisible();
  });

  it('una clase marcada a mano cuenta como vista aunque no tenga video visto', async () => {
    const data = myCourses();
    const lessons = data.subjects[0]?.blocks[0]?.lessons ?? [];
    for (const lesson of lessons) {
      lesson.watchedPercent = null;
      lesson.seenMarked = true;
    }
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    expect(await screen.findByText(text.continue.doneTitle)).toBeVisible();
    expect(await within(group(text.indicators.title)).findByText('2 de 2')).toBeVisible();
  });

  it('lo visto en este dispositivo completa el avance cuando el servidor no lo tiene', async () => {
    const viewer = 'alumno-de-prueba';
    usePreferences.setState({ sessionUserId: viewer });
    recordLocalWatch(viewer, IDS.lesson1, 1, 590, 600);
    board();
    // La primera ya está vista aquí, así que Continuar va a la segunda
    const link = await screen.findByRole('link', { name: /Continuar clase/ });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson2}`);
    expect(await within(group(text.indicators.title)).findByText('1 de 2')).toBeVisible();
  });

  it('sin última clase en este dispositivo, Continuar sigue la del aviso más reciente del servidor', async () => {
    const data = myCourses();
    const lessons = data.subjects[0]?.blocks[0]?.lessons ?? [];
    if (lessons[0]) lessons[0].lastWatchedAt = '2027-01-10T10:00:00Z';
    if (lessons[1]) lessons[1].lastWatchedAt = '2027-01-12T10:00:00Z';
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    const link = await screen.findByRole('link', { name: /Continuar clase/ });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson2}`);
  });

  it('Tu repaso de hoy trae el número y el botón al repaso', async () => {
    board();
    const region = group(text.review.title);
    expect(within(region).getAllByRole('heading', { level: 2 })).toHaveLength(1);
    const card = within(region).getByRole('group', { name: text.review.dueLabel });
    expect(within(card).getByText('12')).toBeVisible();
    expect(within(card).getByText('tarjetas tocan hoy')).toBeVisible();
    expect(within(card).getByRole('link', { name: text.review.start })).toHaveAttribute(
      'href',
      '/repasar',
    );
    await screen.findByRole('link', { name: /Continuar clase/ });
  });

  it('Continuar vuelve a la última clase abierta si no está terminada', async () => {
    board({ lastLessonId: IDS.lesson2 });
    const link = await screen.findByRole('link', { name: /Continuar clase/ });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson2}`);
  });

  it('sin repasos hoy lo dice y el botón lleva a las tarjetas', async () => {
    board({ dueCards: 0 });
    const region = group(text.review.title);
    expect(within(region).getByText(text.review.none)).toBeVisible();
    expect(within(region).getByRole('link', { name: text.review.startEmpty })).toBeVisible();
    await screen.findByRole('link', { name: /Continuar clase/ });
  });

  it('con una sola tarjeta usa el singular', async () => {
    board({ dueCards: 1 });
    expect(within(group(text.review.title)).getByText('tarjeta toca hoy')).toBeVisible();
    await screen.findByRole('link', { name: /Continuar clase/ });
  });

  it('Lo que sigue da la clase, las tarjetas de mañana, lo que falta del bloque y el vencimiento', async () => {
    board();
    const region = await panel(text.next.title);
    expect(await within(region).findByText(text.next.nextLesson('Clase dos'))).toBeVisible();
    expect(within(region).getByRole('link', { name: /Abrir clase/ })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson2}`,
    );
    expect(within(region).getByText(text.next.tomorrow(8))).toBeVisible();
    expect(within(region).getByText(text.next.blockRemaining(2, 'Bloque uno'))).toBeVisible();
    expect(
      within(region).getByRole('progressbar', { name: /Bloque uno, 0 de 2 clases vistas/ }),
    ).toBeVisible();
    // El vencimiento se dice en la línea del panel cerrado y en su renglón
    expect(within(region).getAllByText(text.next.expiring('Materia de prueba', 10))).toHaveLength(
      2,
    );
    expect(within(region).getAllByRole('listitem')).toHaveLength(4);
    // No ofrece renovar, que el servidor no deja con el acceso vigente. Dice cuándo se puede y lleva a ese curso
    expect(within(region).queryByText(/Renovar/)).toBeNull();
    expect(within(region).getByText(text.next.expiringBuyAgain)).toBeVisible();
    expect(
      within(region).getByRole('link', {
        name: new RegExp(`${text.next.expiringCta}\\s*Materia de prueba`),
      }),
    ).toHaveAttribute('href', '/cursos/materia-de-prueba');
  });

  it('con pocas tarjetas el renglón de mañana dice calibrando y cuánto falta', async () => {
    board({ cards: { scheduled: 4, dueToday: 0, dueTomorrow: 2 } });
    const region = await panel(text.next.title);
    await within(region).findByText(text.next.tomorrowTitle);
    const note = within(region).getByRole('status');
    expect(note).toHaveTextContent('Calibrando');
    expect(note).toHaveTextContent('Faltan 6 tarjetas estudiadas');
    expect(within(region).queryByText(/Mañana se/)).toBeNull();
  });

  it('el aviso de que un acceso vence pronto sale arriba en un renglón, sin abrir ningún panel', async () => {
    board();
    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent('Tu acceso a Materia de prueba vence en 10 días.');
    expect(note).toHaveTextContent(`${text.next.expiringBuyAgain}.`);
    expect(note).not.toHaveTextContent(/Renovar|Renueva/);
    expect(
      within(note).getByRole('link', { name: text.expiryNote.seeCourseFor('Materia de prueba') }),
    ).toHaveAttribute('href', '/cursos/materia-de-prueba');
    // Es un renglón y no una tarjeta, y va antes de las tarjetas
    expect(note.tagName).toBe('P');
    expect(within(note).queryByRole('heading')).toBeNull();
    const continueCard = screen.getByRole('heading', { level: 2, name: text.continue.title });
    expect(
      note.compareDocumentPosition(continueCard) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('sin accesos por vencer, o sin poder leer los cursos, el renglón de aviso no sale', async () => {
    board({ loadCourseLessons: ok('2027-12-09T12:00:00Z') });
    await screen.findByRole('link', { name: /Continuar clase/ });
    expect(screen.queryByRole('note')).toBeNull();
    cleanup();
    board({ loadCourseLessons: fails('failed') });
    await screen.findByText(text.continue.errorTitle);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('un acceso lejano no se avisa', async () => {
    board({ loadCourseLessons: ok('2027-12-09T12:00:00Z') });
    const region = await panel(text.next.title);
    await within(region).findByText(text.next.nextLesson('Clase dos'));
    expect(within(region).queryByText(/vence/)).toBeNull();
  });

  it('Mis cursos lista el avance de cada curso y enlaza a Mis cursos', async () => {
    board();
    const region = await panel(text.courses.title);
    const list = await within(region).findByRole('list', { name: text.courses.listLabel });
    // Un renglón por curso, no por unidad, con el avance repartido entre las dos clases que compró de las tres del
    // catálogo. Es el mismo número que el anillo de la tarjeta en Mis cursos (50 % de una de dos clases) y dice que
    // es de lo comprado
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByRole('link', { name: 'Materia de prueba' })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson1}`,
    );
    expect(
      await within(list).findByRole('progressbar', {
        name: text.courses.progressLabelOwned('Materia de prueba', 25),
      }),
    ).toBeVisible();
    expect(within(list).getByText(text.courses.lessonsOwned(0, 2))).toBeVisible();
    expect(within(list).getByText('0 de 2 clases compradas')).toBeVisible();
    expect(within(list).queryByText(/Bloque uno/)).toBeNull();
    expect(within(region).getByRole('link', { name: text.courses.seeAll })).toHaveAttribute(
      'href',
      '/mis-cursos',
    );
  });

  it('Mis cursos muestra hasta cuatro y avisa de los demás', async () => {
    const data = myCourses();
    const subject = data.subjects[0];
    if (!subject) throw new Error('fixture');
    const block = subject.blocks[0];
    const lesson = block?.lessons[0];
    if (!block || !lesson) throw new Error('fixture');
    for (let n = 0; n < 5; n += 1) {
      data.subjects.push({
        id: `s-${String(n)}`,
        slug: `s-${String(n)}`,
        title: `Extra ${String(n)}`,
        position: n + 1,
        blocks: [
          { ...block, id: `b-${String(n)}`, lessons: [{ ...lesson, id: `l-${String(n)}` }] },
        ],
      });
    }
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    const region = await panel(text.courses.title);
    const list = await within(region).findByRole('list', { name: text.courses.listLabel });
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    expect(within(region).getByText(text.courses.more(2))).toBeVisible();
  });

  it('Recomendados trae solo lo que no tiene, en la tarjeta del catálogo', async () => {
    board();
    const region = await panel(text.recommended.title);
    const list = await within(region).findByRole('list', { name: text.recommended.listLabel });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByRole('link', { name: 'Alfa del corazón' })).toHaveAttribute(
      'href',
      '/cursos/otra-materia/alfa',
    );
    expect(within(region).getByRole('link', { name: text.recommended.seeAll })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(OTHER.block).toBeTruthy();
  });

  it('Recomendados dice cuando ya tiene todo', async () => {
    board({
      loadAccess: access([accessEntry({ scope: 'all_courses' })]),
    });
    const region = await panel(text.recommended.title);
    expect(await within(region).findByText(new RegExp(text.recommended.emptyTitle))).toBeVisible();
  });

  it('sin cursos, Continuar y Mis cursos invitan al catálogo', async () => {
    board({
      loadCourseLessons: () => Promise.resolve({ ok: true, courses: { subjects: [] } }),
      cards: null,
    });
    const region = group(text.continue.title);
    expect(await within(region).findByText(text.continue.emptyTitle)).toBeVisible();
    expect(within(region).getByRole('link', { name: text.continue.emptyCta })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(
      within(await panel(text.courses.title)).getByRole('link', { name: text.courses.emptyCta }),
    ).toHaveAttribute('href', '/cursos');
    expect(within(await panel(text.next.title)).getByText(text.next.empty)).toBeVisible();
  });

  it('con todas las clases vistas lo celebra y manda al catálogo', async () => {
    const data = myCourses();
    for (const lesson of data.subjects[0]?.blocks[0]?.lessons ?? []) lesson.watchedPercent = 100;
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    expect(await screen.findByText(text.continue.doneTitle)).toBeVisible();
  });

  it('sin sesión de la nube nada se rompe, el repaso queda y no se ofrece catálogo', async () => {
    board({
      loadCourseLessons: fails('unauthorized'),
      loadCatalog: () => Promise.resolve({ ok: false, reason: 'failed' }),
    });
    expect(await screen.findByText(text.continue.emptyTitle)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: text.recommended.title })).toBeNull();
    expect(
      within(group(text.review.title)).getByRole('link', { name: text.review.start }),
    ).toBeVisible();
    // Lo que sigue conserva las tarjetas de mañana
    expect(within(await panel(text.next.title)).getByText(text.next.tomorrow(8))).toBeVisible();
  });

  it('en otro dispositivo manda a Dispositivos', async () => {
    board({ loadCourseLessons: fails('device') });
    const region = group(text.continue.title);
    expect(await within(region).findByText(text.continue.deviceTitle)).toBeVisible();
    expect(within(region).getByRole('link', { name: text.continue.deviceCta })).toBeVisible();
  });

  it('un fallo de los cursos avisa en sus bloques, deja el repaso y se reintenta', async () => {
    const load = vi
      .fn<() => Promise<MyCourseLessonsResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValue({ ok: true, courses: myCourses() });
    board({ loadCourseLessons: load });
    const region = group(text.continue.title);
    expect(await within(region).findByText(text.continue.errorTitle)).toBeVisible();
    expect(
      within(await panel(text.courses.title)).getByText(text.courses.errorTitle),
    ).toBeVisible();
    expect(
      within(group(text.review.title)).getByRole('link', { name: text.review.start }),
    ).toBeVisible();
    fireEvent.click(within(region).getByRole('button', { name: text.retry }));
    expect(await screen.findByRole('link', { name: /Continuar clase/ })).toBeVisible();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('un fallo del catálogo solo afecta a Recomendados', async () => {
    board({ loadCatalog: () => Promise.resolve({ ok: false, reason: 'failed' }) });
    expect(await screen.findByRole('link', { name: /Continuar clase/ })).toBeVisible();
    const region = await panel(text.recommended.title);
    expect(await within(region).findByText(text.recommended.errorTitle)).toBeVisible();
    expect(within(region).getByRole('button', { name: t.states.error.retry })).toBeVisible();
  });

  it('mientras carga muestra esqueletos con su aviso', () => {
    board({ loadCourseLessons: () => new Promise(() => undefined) });
    expect(screen.getAllByRole('status').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(text.loading).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('link', { name: /Continuar clase/ })).toBeNull();
  });
});
