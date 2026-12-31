// @vitest-environment jsdom
// Mis calificaciones de un curso. Cada cuestionario con su mejor y su último resultado y sus intentos, leídos del
// servidor. Lo que ya no se puede abrir conserva sus calificaciones sin botón de contestar. Y los estados, incluido el
// de la base que todavía no tiene la función
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QuizAttemptSummary, QuizGradeItem, QuizGrades } from '@/data/catalog/quizzes';
import { contentLaneText } from '@/i18n/lanes/content';
import { quizGradesText as table } from '@/i18n/lanes/myCourses';
import type { LoadQuizGradesFn } from './loaders';
import { QuizGradesScreen } from './QuizGradesScreen';

afterEach(cleanup);

const text = contentLaneText.quiz;
const grades = text.grades;
const BLOCK = '40000000-0000-4000-8000-000000000001';
const LESSON = '50000000-0000-4000-8000-000000000001';
const QUIZ_A = '60000000-0000-4000-8000-000000000001';
const QUIZ_B = '60000000-0000-4000-8000-000000000002';
const QUIZ_C = '60000000-0000-4000-8000-000000000003';

const attempt = (id: string, day: number, score: number): QuizAttemptSummary => ({
  id,
  submittedAt: `2027-01-${String(day).padStart(2, '0')}T16:00:00Z`,
  score,
  correctCount: Math.floor(score / 10),
  gradedCount: 10,
  openCount: 0,
  late: false,
});

const item = (extra: Partial<QuizGradeItem> = {}): QuizGradeItem => ({
  id: QUIZ_A,
  title: 'Cuestionario de pleura',
  scope: 'lesson',
  lessonId: LESSON,
  lessonTitle: 'Pleura y pulmones',
  questionCount: 10,
  timeLimitSeconds: null,
  canOpen: true,
  attemptCount: 0,
  bestScore: null,
  lastScore: null,
  lastAt: null,
  attempts: [],
  ...extra,
});

const data = (quizzes: QuizGradeItem[]): QuizGrades => ({
  course: { id: BLOCK, title: 'Tórax', subjectTitle: 'Anatomía' },
  quizzes,
});

const loaded =
  (quizzes: QuizGradeItem[]): LoadQuizGradesFn =>
  () =>
    Promise.resolve({ ok: true as const, grades: data(quizzes) });

const renderGrades = (loadGrades: LoadQuizGradesFn, entry = `/calificaciones/${BLOCK}`) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <QuizGradesScreen blockId={BLOCK} loadGrades={loadGrades} />
    </MemoryRouter>,
  );

describe('Mis calificaciones', () => {
  it('lista los cuestionarios del curso con su mejor y su último resultado y sus intentos', async () => {
    const load = vi.fn(
      loaded([
        item({
          attemptCount: 2,
          bestScore: 90,
          lastScore: 70,
          lastAt: '2027-01-20T16:00:00Z',
          attempts: [attempt('a2', 20, 70), attempt('a1', 18, 90)],
        }),
        item({
          id: QUIZ_B,
          title: 'Repaso del bloque',
          scope: 'block',
          lessonId: null,
          lessonTitle: null,
          timeLimitSeconds: 600,
        }),
      ]),
    );
    renderGrades(load);
    expect(screen.getByRole('status')).toHaveTextContent(grades.loading);
    expect(await screen.findByText(grades.lead('Tórax'))).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: grades.title })).toBeVisible();
    expect(load).toHaveBeenCalledWith(BLOCK);
    expect(screen.getByText('Anatomía')).toBeVisible();
    expect(screen.getByText(grades.summary(1, 2))).toBeVisible();

    const cards = within(screen.getByRole('list', { name: grades.listLabel })).getAllByRole(
      'heading',
      { level: 2 },
    );
    expect(cards.map((card) => card.textContent)).toEqual([
      'Cuestionario de pleura',
      'Repaso del bloque',
    ]);

    // El encabezado de la tabla. Es solo para la vista, los rótulos de cada dato siguen en su renglón
    const head = document.querySelector('[data-grades-head]');
    expect(head).toHaveAttribute('aria-hidden', 'true');
    expect([...(head?.children ?? [])].map((cell) => cell.textContent)).toEqual([
      table.columns.quiz,
      table.columns.questions,
      grades.bestLabel,
      grades.lastLabel,
      table.columns.attempts,
      '',
    ]);

    // El contestado. Mejor, último, cuántos intentos y cada uno con su fecha
    const done = within(cards[0]?.closest('li') as HTMLElement);
    expect(done.getByText(table.ofLesson('Pleura y pulmones'))).toBeVisible();
    expect(done.getByText(text.questions(10))).toBeVisible();
    expect(done.getByText(grades.bestLabel).nextElementSibling).toHaveTextContent(text.score('90'));
    expect(done.getByText(grades.lastLabel).nextElementSibling).toHaveTextContent(text.score('70'));
    const toggle = done.getByRole('button', {
      name: table.seeAttemptsFor(2, 'Cuestionario de pleura'),
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(done.getByText(text.history.row(7, 10))).not.toBeVisible();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(done.getByText(text.history.row(7, 10))).toBeVisible();
    expect(done.getByText(text.history.row(9, 10))).toBeVisible();
    expect(
      done.getByRole('link', { name: table.againFor('Cuestionario de pleura') }),
    ).toHaveAttribute('href', `/cuestionario/${QUIZ_A}?clase=${LESSON}`);

    // El que falta. Dice que no se ha contestado y lleva a contestarlo
    const pending = within(cards[1]?.closest('li') as HTMLElement);
    expect(pending.getByText(text.scopeBlock)).toBeVisible();
    expect(pending.getByText(`${text.questions(10)}, ${table.minutes(10)}`)).toBeVisible();
    expect(pending.getByText(grades.notTaken)).toBeVisible();
    expect(pending.queryByRole('button')).toBeNull();
    expect(pending.getByRole('link', { name: text.startFor('Repaso del bloque') })).toHaveAttribute(
      'href',
      `/cuestionario/${QUIZ_B}`,
    );
  });

  it('un cuestionario que ya no se puede abrir conserva sus calificaciones, sin botón de contestar', async () => {
    renderGrades(
      loaded([
        item({
          id: QUIZ_C,
          title: 'Cuestionario retirado',
          scope: 'subject',
          lessonId: null,
          lessonTitle: null,
          canOpen: false,
          attemptCount: 1,
          bestScore: 80,
          lastScore: 80,
          lastAt: '2027-01-10T16:00:00Z',
          attempts: [attempt('a1', 10, 80)],
        }),
      ]),
    );
    expect(await screen.findByText(grades.noLongerOpen)).toBeVisible();
    const row = within(screen.getByRole('listitem'));
    expect(row.getByText(grades.bestLabel).nextElementSibling).toHaveTextContent(text.score('80'));
    expect(row.getByText(text.scopeSubject)).toBeVisible();
    expect(
      screen.queryByRole('link', { name: table.againFor('Cuestionario retirado') }),
    ).toBeNull();
    expect(screen.queryByRole('link', { name: text.startFor('Cuestionario retirado') })).toBeNull();
  });

  it('avisa cuando el servidor tiene más intentos de los que mandó', async () => {
    renderGrades(
      loaded([
        item({
          attemptCount: 25,
          bestScore: 50,
          lastScore: 50,
          lastAt: '2027-01-20T16:00:00Z',
          attempts: Array.from({ length: 10 }, (_, index) => attempt(`a${index}`, 20 - index, 50)),
        }),
      ]),
    );
    expect(await screen.findByText(text.history.truncated(10, 25))).toBeInTheDocument();
  });

  it('un intento sin calificación lo dice en vez de inventar un número', async () => {
    renderGrades(
      loaded([
        item({
          attemptCount: 1,
          bestScore: null,
          lastScore: null,
          lastAt: null,
          attempts: [],
        }),
      ]),
    );
    const row = within(await screen.findByRole('listitem'));
    const best = row.getByText(grades.bestLabel).nextElementSibling;
    expect(best).toHaveTextContent(text.intro.noScoreValue);
    expect(row.getByText(table.seeAttempts(1))).toBeVisible();
  });

  it('vuelve a la clase de la que se llegó, y los cuestionarios sin clase regresan a ella', async () => {
    renderGrades(
      loaded([item({ id: QUIZ_B, title: 'Repaso del bloque', scope: 'block', lessonId: null })]),
      `/calificaciones/${BLOCK}?clase=${LESSON}`,
    );
    expect(await screen.findByRole('link', { name: text.backToLesson })).toHaveAttribute(
      'href',
      `/clase/${LESSON}`,
    );
    expect(screen.getByRole('link', { name: text.startFor('Repaso del bloque') })).toHaveAttribute(
      'href',
      `/cuestionario/${QUIZ_B}?clase=${LESSON}`,
    );
  });

  it('sin clase de origen vuelve a Mis cursos', async () => {
    renderGrades(loaded([item()]));
    expect(await screen.findByRole('link', { name: text.backToCourses })).toHaveAttribute(
      'href',
      '/mis-cursos',
    );
  });

  it('un curso sin cuestionarios lo dice', async () => {
    renderGrades(loaded([]));
    expect(await screen.findByText(grades.emptyTitle)).toBeVisible();
    expect(screen.getByText(grades.emptyBody)).toBeVisible();
    expect(screen.queryByRole('list', { name: grades.listLabel })).toBeNull();
  });
});

describe('Mis calificaciones, estados', () => {
  const failing =
    (reason: 'unavailable' | 'no_access' | 'device' | 'unauthorized' | 'failed') => () =>
      Promise.resolve({ ok: false as const, reason });

  it('si la base todavía no tiene la función, lo dice sin romperse', async () => {
    renderGrades(failing('unavailable'));
    expect(await screen.findByText(grades.unavailableTitle)).toBeVisible();
    expect(screen.getByText(grades.unavailableBody)).toBeVisible();
    expect(screen.getByRole('link', { name: text.backToCourses })).toBeVisible();
  });

  it('un curso que no existe o no es tuyo no enseña nada', async () => {
    renderGrades(failing('no_access'));
    expect(await screen.findByText(grades.noAccessTitle)).toBeVisible();
    expect(screen.queryByRole('list', { name: grades.listLabel })).toBeNull();
  });

  it('en otro dispositivo manda a Dispositivos', async () => {
    renderGrades(failing('device'));
    expect(await screen.findByText(text.deviceTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.devicesLink })).toBeVisible();
  });

  it('sin sesión manda a entrar', async () => {
    renderGrades(failing('unauthorized'));
    expect(await screen.findByText(grades.unauthorizedTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.signIn })).toBeVisible();
  });

  it('un fallo de carga deja reintentar', async () => {
    const user = userEvent.setup();
    const load = vi
      .fn<LoadQuizGradesFn>()
      .mockRejectedValueOnce(new Error('red'))
      .mockResolvedValueOnce({ ok: false as const, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true as const, grades: data([item()]) });
    renderGrades(load);
    expect(await screen.findByText(grades.errorTitle)).toBeVisible();
    await user.click(screen.getByRole('button'));
    expect(await screen.findByText(grades.errorTitle)).toBeVisible();
    await user.click(screen.getByRole('button'));
    expect(await screen.findByText('Cuestionario de pleura')).toBeVisible();
    expect(load).toHaveBeenCalledTimes(3);
  });
});
