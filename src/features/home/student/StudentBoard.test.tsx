// @vitest-environment jsdom
// Tablero del Inicio del alumno de pregrado (lámina 9). Cada bloque con su carga, su vacío y su error, sin nube y sin que
// un fallo tumbe a los demás
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import type { MyCourseLessonsResult } from '@/data/catalog/myCourses';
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
const COUNTS = { cards: 80, decks: 1, outlines: 20, outlineSubjects: 5 };

function board(props: Partial<StudentBoardProps> = {}) {
  return render(
    <MemoryRouter>
      <StudentBoard
        dueCards={12}
        counts={COUNTS}
        today="2027-01-15"
        heatmap={<p>Mapa de actividad</p>}
        focusTimer={<p>Pomodoro</p>}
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
  note: 'Temas 1 a 4',
  isPrivate: true,
};

describe('Inicio del alumno, tablero', () => {
  it('muestra los cuatro bloques en orden, con el mapa siempre a la vista y sin h1', async () => {
    board();
    await screen.findByRole('link', { name: /Continuar clase/ });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      text.classes.title,
      text.study.title,
      text.dates.title,
      text.constancy.title,
    ]);
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(within(region(text.constancy.title)).getByText('Mapa de actividad')).toBeVisible();
    expect(within(region(text.study.title)).getByText('Pomodoro')).toBeVisible();
  });

  it('Tus clases lleva a la clase en que va, con su avance y la que sigue', async () => {
    board();
    const block = region(text.classes.title);
    const link = await within(block).findByRole('link', { name: /Continuar clase/ });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson1}`);
    const card = within(block).getByRole('article', { name: 'Clase uno' });
    expect(within(card).getByText('Materia de prueba')).toBeVisible();
    expect(within(card).getByRole('progressbar', { name: /Clase uno, visto 50 %/ })).toBeVisible();
    expect(within(card).getByRole('link', { name: 'Después sigue Clase dos' })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson2}`,
    );
    expect(within(block).getByRole('link', { name: /Ver todos tus cursos/ })).toHaveAttribute(
      'href',
      '/mis-cursos',
    );
  });

  it('una clase sin dato de avance dice que todavía no la empiezas', async () => {
    const data = myCourses();
    const first = data.subjects[0]?.blocks[0]?.lessons[0];
    if (first) first.watchedPercent = null;
    board({ loadCourseLessons: () => Promise.resolve({ ok: true, courses: data }) });
    await screen.findByRole('link', { name: /Continuar clase/ });
    expect(screen.getByText(text.classes.notStarted)).toBeVisible();
  });

  it('vuelve a la última clase abierta si no está terminada', async () => {
    board({ lastLessonId: IDS.lesson2 });
    const link = await screen.findByRole('link', { name: /Continuar clase/ });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson2}`);
  });

  it('lo visto en este dispositivo completa el avance cuando el servidor no lo tiene', async () => {
    const viewer = 'alumno-de-prueba';
    usePreferences.setState({ sessionUserId: viewer });
    recordLocalWatch(viewer, IDS.lesson1, 1, 590, 600);
    board();
    // La primera ya está vista aquí, así que Continuar va a la segunda
    const link = await screen.findByRole('link', { name: /Continuar clase/ });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson2}`);
  });

  it('Tu estudio dice las tarjetas de hoy, los mazos y los apuntes, y lleva a cada uno', async () => {
    board();
    const block = within(region(text.study.title));
    expect(block.getByText('Hoy te tocan 12 tarjetas')).toBeVisible();
    expect(block.getByRole('link', { name: text.study.review.start })).toHaveAttribute(
      'href',
      '/repasar',
    );
    expect(block.getByText('80 tarjetas · 1 mazo')).toBeVisible();
    expect(block.getByRole('link', { name: text.study.decks.cta })).toHaveAttribute(
      'href',
      '/mazos',
    );
    expect(block.getByText('20 temas · 5 asignaturas')).toBeVisible();
    expect(block.getByRole('link', { name: text.study.outlines.cta })).toHaveAttribute(
      'href',
      '/apuntes',
    );
    await screen.findByRole('link', { name: /Continuar clase/ });
  });

  it('sin repasos, mazos ni apuntes lo dice, y con uno usa el singular', () => {
    board({ dueCards: 0, counts: { cards: 0, decks: 0, outlines: 0, outlineSubjects: 0 } });
    expect(screen.getByText(text.study.review.none)).toBeVisible();
    expect(screen.getByText('Todavía no tienes mazos')).toBeVisible();
    expect(screen.getByText('Todavía no tienes apuntes')).toBeVisible();
    cleanup();
    board({ dueCards: 1, counts: { cards: 1, decks: 2, outlines: 1, outlineSubjects: 0 } });
    expect(screen.getByText('Hoy te toca 1 tarjeta')).toBeVisible();
    expect(screen.getByText('1 tarjeta · 2 mazos')).toBeVisible();
    expect(screen.getByText('1 tema')).toBeVisible();
  });

  it('Tus fechas importantes trae el vencimiento del curso, y al abrirlo dice cuánto falta y a dónde ir', async () => {
    board();
    const block = within(region(text.dates.title));
    const what = await block.findByText('Vence tu acceso a Materia de prueba');
    const list = block.getByRole('list', { name: text.dates.listLabel });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(block.getByText('25 de enero de 2027')).toBeVisible();
    const details = what.closest('details');
    expect(details).not.toHaveAttribute('open');
    fireEvent.click(what);
    expect(details).toHaveTextContent('Faltan 10 días');
    // No ofrece renovar, que el servidor no deja con el acceso vigente
    expect(details).toHaveTextContent(text.dates.buyAgain);
    expect(details).not.toHaveTextContent(/Renovar|Renueva/);
    expect(
      block.getByRole('link', { name: text.dates.seeCourseFor('Materia de prueba'), hidden: true }),
    ).toHaveAttribute('href', '/cursos/materia-de-prueba');
    expect(block.getByRole('link', { name: /Ver tu calendario/ })).toHaveAttribute(
      'href',
      '/calendario',
    );
  });

  it('las fechas que anotó el alumno van con las demás, por día y con su nota', async () => {
    board({ ownDates: { dates: [ownDate], loading: false, failed: false, retry: vi.fn() } });
    await screen.findByText('Vence tu acceso a Materia de prueba');
    const rows = within(region(text.dates.title)).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('summary')?.textContent)).toEqual([
      '20 de enero de 2027Parcial de Bioquímica',
      '25 de enero de 2027Vence tu acceso a Materia de prueba',
    ]);
    expect(rows[0]).toHaveTextContent('Temas 1 a 4');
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
    expect(block.queryByRole('link', { name: /Ver todos tus cursos/ })).toBeNull();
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
  });

  it('sin sesión de la nube nada se rompe y Tu estudio queda', async () => {
    board({ loadCourseLessons: fails('unauthorized') });
    expect(await screen.findByText(text.classes.emptyTitle)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('link', { name: text.study.review.start })).toBeVisible();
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
    expect(screen.getByRole('link', { name: text.study.review.start })).toBeVisible();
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
