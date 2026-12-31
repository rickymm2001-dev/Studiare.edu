// @vitest-environment jsdom
// La tabla Tus clases. En computadora con sus columnas y en el teléfono un renglón por clase, con el filtro por materia
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyLesson, MySubject } from '@/data/catalog/myCourses';
import type { QuizGradeItem } from '@/data/catalog/quizzes';
import { contentLaneText } from '@/i18n/lanes/content';
import { myCoursesText } from '@/i18n/lanes/myCourses';
import { LessonsTable, VISIBLE_LESSONS, VISIBLE_LESSONS_PHONE } from './LessonsTable';
import type { UnitQuizzes } from './myCoursesView';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const my = contentLaneText.myCourses;
const text = myCoursesText.lessons;

const lesson = (id: string, patch: Partial<MyLesson> = {}): MyLesson => ({
  id,
  title: `Clase ${id}`,
  description: '',
  position: 0,
  durationSeconds: 1440,
  endsAt: '2027-12-01T00:00:00Z',
  watchedSeconds: 0,
  watchedPercent: null,
  ...patch,
});
const course = (id: string, title: string, lessons: MyLesson[]): MySubject => ({
  id,
  slug: id,
  title,
  position: 0,
  blocks: [{ id: `u-${id}`, slug: 'u', title: `Unidad de ${title}`, position: 0, lessons }],
});
const quiz = (patch: Partial<QuizGradeItem>): QuizGradeItem => ({
  id: 'q1',
  title: 'Cuestionario uno',
  scope: 'lesson',
  lessonId: 'a',
  lessonTitle: null,
  questionCount: 3,
  timeLimitSeconds: null,
  canOpen: true,
  attemptCount: 0,
  bestScore: null,
  lastScore: null,
  lastAt: null,
  attempts: [],
  ...patch,
});

const BIO = course('bio', 'Biología', [lesson('a', { watchedPercent: 50 }), lesson('b')]);
const FIS = course('fis', 'Fisiología', [lesson('c', { watchedPercent: 100 })]);
const NONE: UnitQuizzes = new Map([
  ['u-bio', []],
  ['u-fis', []],
]);

const wideScreen = () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
};
function Where() {
  return <output>{useLocation().pathname}</output>;
}
const show = (subjects: MySubject[], quizzes: UnitQuizzes | null = NONE, onRetry = vi.fn()) =>
  render(
    <MemoryRouter>
      <LessonsTable subjects={subjects} quizzes={quizzes} onRetryQuizzes={onRetry} />
      <Where />
    </MemoryRouter>,
  );

describe('Tus clases', () => {
  it('en computadora es una tabla con unidad, avance y cuestionario', () => {
    wideScreen();
    show(
      [BIO, FIS],
      new Map([
        ['u-bio', [quiz({ attemptCount: 1, bestScore: 75 }), quiz({ id: 'q2', lessonId: 'b' })]],
        ['u-fis', null],
      ]),
    );
    const table = screen.getByRole('table', { name: text.title });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((head) => head.textContent),
    ).toEqual([text.lesson, text.unit, text.progress, text.quiz]);
    const [, first, second, third] = within(table).getAllByRole('row');
    expect(first).toHaveTextContent(my.watched(50));
    expect(first).toHaveTextContent('Unidad de Biología');
    expect(within(first as HTMLElement).getByRole('link', { name: 'Clase a' })).toHaveAttribute(
      'href',
      '/clase/a',
    );
    expect(
      within(first as HTMLElement).getByRole('link', { name: text.quizBestFor(75, 'Clase a') }),
    ).toHaveAttribute('href', '/calificaciones/u-bio');
    expect(second).toHaveTextContent(text.notStarted);
    expect(
      within(second as HTMLElement).getByRole('link', {
        name: text.quizAnswerFor('Cuestionario uno'),
      }),
    ).toHaveAttribute('href', '/cuestionario/q2?clase=b');
    expect(third).toHaveTextContent(my.lessonDone);
    expect(third).toHaveTextContent(text.quizUnknown);
  });

  it('en el teléfono el cuestionario de cada clase también se ve', () => {
    show([BIO], new Map([['u-bio', [quiz({})]]]));
    expect(screen.queryByRole('table')).toBeNull();
    const [first] = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(
      within(first as HTMLElement).getByRole('link', {
        name: text.quizAnswerFor('Cuestionario uno'),
      }),
    ).toBeVisible();
  });

  it('filtra por materia, y con una sola no ofrece el filtro', async () => {
    const user = userEvent.setup();
    show([BIO, FIS]);
    const filters = within(screen.getByRole('group', { name: text.filterLabel }));
    await user.click(filters.getByRole('button', { name: 'Fisiología' }));
    expect(screen.queryByRole('link', { name: 'Clase a' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Clase c' })).toBeVisible();
    expect(screen.getByText(text.count(1, false))).toBeVisible();
    for (const chip of filters.getAllByRole('button')) {
      expect(chip).toHaveClass('max-lg:min-h-touch');
    }
    await user.click(filters.getByRole('button', { name: text.all }));
    expect(screen.getByRole('link', { name: 'Clase a' })).toBeVisible();
    cleanup();
    show([BIO]);
    expect(screen.queryByRole('group', { name: text.filterLabel })).toBeNull();
  });

  it('con muchas clases enseña las primeras y un botón para verlas todas', async () => {
    const user = userEvent.setup();
    const total = VISIBLE_LESSONS + 3;
    const many = course(
      'bio',
      'Biología',
      Array.from({ length: total }, (_, index) => lesson(String(index))),
    );
    show([many]);
    expect(screen.getAllByRole('listitem')).toHaveLength(VISIBLE_LESSONS_PHONE);
    const more = screen.getByRole('button', { name: text.showAll(total) });
    expect(more).toHaveClass('max-lg:min-h-touch');
    await user.click(more);
    expect(screen.getAllByRole('listitem')).toHaveLength(total);
    cleanup();
    wideScreen();
    show([many]);
    // Un renglón más, el del encabezado
    expect(screen.getAllByRole('row')).toHaveLength(VISIBLE_LESSONS + 1);
  });

  it('la clase y su cuestionario se tocan en 44 px, en teléfono y en tableta', () => {
    const quizzes: UnitQuizzes = new Map([
      ['u-bio', [quiz({ attemptCount: 1, bestScore: 75 }), quiz({ id: 'q2', lessonId: 'b' })]],
    ]);
    const check = () => {
      for (const name of [
        'Clase a',
        text.quizBestFor(75, 'Clase a'),
        text.quizAnswerFor('Cuestionario uno'),
      ]) {
        expect(screen.getByRole('link', { name })).toHaveClass('min-h-touch', 'items-center');
      }
    };
    show([BIO], quizzes);
    check();
    cleanup();
    wideScreen();
    show([BIO], quizzes);
    check();
  });

  it('en la tabla ancha tocar el renglón abre la clase, y el cuestionario sigue siendo suyo', async () => {
    const user = userEvent.setup();
    wideScreen();
    show([BIO], new Map([['u-bio', [quiz({ attemptCount: 1, bestScore: 75 })]]]));
    await user.click(screen.getByRole('link', { name: text.quizBestFor(75, 'Clase a') }));
    expect(screen.getByRole('status')).toHaveTextContent('/calificaciones/u-bio');
    await user.click(screen.getByRole('cell', { name: text.notStarted }));
    expect(screen.getByRole('status')).toHaveTextContent('/clase/b');
  });

  it('mientras cargan los cuestionarios lo dice una sola vez y no en cada renglón', () => {
    show([BIO], null);
    expect(screen.getAllByText(text.quizLoading)).toHaveLength(1);
    expect(screen.queryByText(text.quizNone)).toBeNull();
  });

  it('solo dice que van primero las que lleva a medias si hay alguna en la lista', async () => {
    const user = userEvent.setup();
    const fresh = course('fis', 'Fisiología', [lesson('c'), lesson('d')]);
    show([BIO, fresh]);
    expect(screen.getByText(text.count(4, true))).toHaveTextContent('a medias');
    await user.click(screen.getByRole('button', { name: 'Fisiología' }));
    expect(screen.getByText('2 clases')).toBeVisible();
  });

  it('un cuestionario cerrado que no contestó no sale como si no hubiera', () => {
    show([BIO], new Map([['u-bio', [quiz({ canOpen: false })]]]));
    const [first, second] = screen.getAllByRole('listitem');
    expect(first).toHaveTextContent(text.quizClosed);
    expect(second).toHaveTextContent(text.quizNone);
  });

  it('si no cargó ningún cuestionario lo dice y deja reintentar, sin perder el foco', async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    show(
      [BIO, FIS],
      new Map([
        ['u-bio', null],
        ['u-fis', []],
      ]),
      retry,
    );
    expect(screen.queryByText(text.quizFailed)).toBeNull();
    cleanup();
    show(
      [BIO, FIS],
      new Map([
        ['u-bio', null],
        ['u-fis', null],
      ]),
      retry,
    );
    expect(screen.getByText(text.quizFailed)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.quizRetry }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: text.title })).toHaveFocus();
  });

  it('con la tabla angosta la unidad deja su columna y va debajo del nombre', () => {
    wideScreen();
    show([BIO, FIS]);
    const table = screen.getByRole('table', { name: text.title });
    expect(table.closest('section')).toHaveClass('@container/clases');
    // La clase que esconde la columna cuenta con que Unidad es la segunda
    expect(within(table).getAllByRole('columnheader')[1]).toHaveTextContent(text.unit);
    const under = table.querySelector('[data-unit-under]');
    expect(under).toHaveTextContent('Unidad de Biología, Biología');
    expect(under).toHaveClass('@min-[46rem]/clases:hidden');
  });

  it('una clase sin duración dice el porcentaje visto', () => {
    show([course('bio', 'Biología', [lesson('a', { watchedPercent: 40, durationSeconds: null })])]);
    expect(screen.getByText(my.watched(40))).toBeVisible();
  });
});
