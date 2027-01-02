// @vitest-environment jsdom
// La pantalla de un cuestionario, con sus preguntas, su nombre y tiempo límite, publicar y esconder, y sus resultados. La API es de
// mentira y las preguntas son de relleno. El router es de los que detienen la salida, como el de la app
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import { SERVER_UPDATE_NEEDED } from '@/data/instructor/instructorApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { QuizEditorScreen } from './QuizEditorScreen';
import { UnsavedChangesArea } from './unsavedChanges';

vi.setConfig({ testTimeout: 30_000 });

const text = panelsLaneText.instructor;
const copy = text.quizScreen;
const words = text.quizzes;
const S1 = '11111111-1111-4111-8111-111111111111';
const B1 = '22222222-2222-4222-8222-222222222222';
const L1 = '33333333-3333-4333-8333-333333333333';
const Q1 = '55555555-5555-4555-8555-555555555555';
const FROM = { from: 'admin' };

const P1 = {
  id: 'a1111111-5555-4555-8555-555555555555',
  kind: 'single',
  prompt: '¿Cuántas cámaras tiene el corazón?',
  options: [
    { id: 'o1', text: 'Cuatro' },
    { id: 'o2', text: 'Dos' },
  ],
  correct: ['o1'],
  explanation: '',
  biasTags: [],
};
const P2 = {
  ...P1,
  id: 'a2222222-5555-4555-8555-555555555555',
  kind: 'true_false',
  prompt: 'El corazón es un músculo',
  options: [],
  correct: ['true'],
};
const QUIZ = {
  id: Q1,
  title: 'Repaso',
  status: 'draft',
  timeLimitSeconds: null,
  questionCount: 0,
  scope: 'lesson',
  hasAttempts: false,
  questions: [] as unknown[],
};
const TWO = { ...QUIZ, questionCount: 2, questions: [P1, P2] };

beforeEach(() => {
  usePreferences.setState({ role: 'instructor' });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

function open(
  quiz: Record<string, unknown> = QUIZ,
  {
    at = text.quizScreenPath(S1, Q1, 'lesson', L1),
    ...overrides
  }: Parameters<typeof fakeApi>[0] & { at?: string } = {},
) {
  // Lo que se guarda se vuelve a leer, como en el servidor
  const world = { quiz };
  const api = fakeApi({ getQuiz: () => Promise.resolve(ok(world.quiz)), ...overrides });
  const [pathname = '', search = ''] = at.split('?');
  const router = createMemoryRouter(
    [
      {
        element: (
          <UnsavedChangesArea>
            <QuizEditorScreen api={api} />
          </UnsavedChangesArea>
        ),
        path: '/instructor/materias/:subjectId/cuestionarios/:quizId',
      },
      { path: '/instructor/materias/:subjectId', element: <p>La página del curso</p> },
      {
        path: '/instructor/materias/:subjectId/clases/:lessonId',
        element: <p>La pantalla de la clase</p>,
      },
    ],
    { initialEntries: [{ pathname, search: search === '' ? '' : `?${search}`, state: FROM }] },
  );
  render(<RouterProvider router={router} />);
  return { api, router, world, where: () => router.state.location };
}

const user = () => userEvent.setup();
type User = ReturnType<typeof user>;
const loaded = () => screen.findByRole('heading', { level: 1, name: 'Repaso' });
const menu = async (me: User) => {
  await me.click(screen.getByRole('button', { name: copy.menuFor('Repaso') }));
  return within(await screen.findByRole('menu'));
};
const list = () => screen.getByRole('list', { name: words.questionsLabel });
const inList = (prompt: string) =>
  within(list()).getByRole('button', { name: new RegExp(prompt.replace('?', '\\?')) });
const prompt = () => screen.getByLabelText(words.promptLabel);
const saveQuestion = () => screen.getByRole('button', { name: words.saveQuestion });

describe('las preguntas de un cuestionario', () => {
  it('uno nuevo llega con la primera lista para escribirse, y pide marcar la correcta', async () => {
    const me = user();
    const { api } = open();
    await loaded();
    expect(await screen.findByText(words.questionsEmpty)).toBeVisible();
    await me.type(prompt(), '¿Cuántas cámaras tiene el corazón?');
    await me.type(screen.getByLabelText(words.optionLabel(1)), 'Cuatro');
    await me.type(screen.getByLabelText(words.optionLabel(2)), 'Dos');
    await me.click(saveQuestion());
    expect(await screen.findByText(words.needCorrect)).toBeVisible();
    expect(api.saveQuestion).not.toHaveBeenCalled();
    await me.click(screen.getByLabelText(words.optionCorrect(1)));
    await me.click(saveQuestion());
    await waitFor(() => {
      expect(api.saveQuestion).toHaveBeenCalled();
    });
    const [quizId, input] = api.saveQuestion.mock.calls[0] as [string, Record<string, unknown>];
    expect(quizId).toBe(Q1);
    expect(input).toMatchObject({
      kind: 'single',
      correct: ['o1'],
      options: [
        { id: 'o1', text: 'Cuatro' },
        { id: 'o2', text: 'Dos' },
      ],
    });
  });

  it('guardar una nueva la deja abierta, y guardarla otra vez la corrige en lugar de repetirla', async () => {
    const me = user();
    const { api, world } = open(TWO, {
      saveQuestion: (_quiz: string, input: { id?: string; prompt: string }) => {
        const saved = { ...P1, ...input, id: input.id ?? 'nueva' };
        world.quiz = { ...TWO, questionCount: 3, questions: [P1, P2, saved] };
        return Promise.resolve(ok(saved.id));
      },
    });
    await loaded();
    await me.click(await screen.findByRole('button', { name: words.newQuestion }));
    const field = prompt();
    await me.type(field, 'Nueva');
    await me.type(screen.getByLabelText(words.optionLabel(1)), 'Sí');
    await me.type(screen.getByLabelText(words.optionLabel(2)), 'No');
    await me.click(screen.getByLabelText(words.optionCorrect(2)));
    await me.click(saveQuestion());
    expect(await screen.findByText(words.questionSaved)).toBeVisible();
    await waitFor(() => {
      expect(inList('Nueva')).toHaveAttribute('aria-current', 'true');
    });
    // El botón se apaga mientras guarda. Al terminar el foco regresa a él, no al principio de la página
    await waitFor(() => {
      expect(saveQuestion()).toHaveFocus();
    });
    // Es el mismo campo, no uno vuelto a montar. Lo que se siga escribiendo no se pierde
    expect(prompt()).toBe(field);
    await me.type(field, ' y corregida');
    await me.click(saveQuestion());
    await waitFor(() => {
      expect(api.saveQuestion).toHaveBeenCalledTimes(2);
    });
    expect(api.saveQuestion.mock.calls[1]?.[1]).toMatchObject({
      id: 'nueva',
      prompt: 'Nueva y corregida',
    });
  });

  it('Guardar y agregar otra deja el formulario en blanco', async () => {
    const me = user();
    const { api } = open();
    await loaded();
    await me.type(await screen.findByLabelText(words.promptLabel), 'Una');
    await me.type(screen.getByLabelText(words.optionLabel(1)), 'Sí');
    await me.type(screen.getByLabelText(words.optionLabel(2)), 'No');
    await me.click(screen.getByLabelText(words.optionCorrect(1)));
    await me.click(screen.getByRole('button', { name: words.saveAndNew }));
    await waitFor(() => {
      expect(prompt()).toHaveValue('');
    });
    expect(api.saveQuestion).toHaveBeenCalledTimes(1);
    // Listo para escribir la siguiente
    await waitFor(() => {
      expect(prompt()).toHaveFocus();
    });
  });

  it('corrigiendo una que ya existe también se puede guardar y agregar otra, y sin cambios no se ofrece', async () => {
    const me = user();
    const { api } = open(TWO);
    await loaded();
    expect(screen.queryByRole('button', { name: words.saveAndNew })).toBeNull();
    await me.type(prompt(), ' De relleno');
    await me.click(screen.getByRole('button', { name: words.saveAndNew }));
    await waitFor(() => {
      expect(prompt()).toHaveValue('');
    });
    expect(api.saveQuestion).toHaveBeenCalledExactlyOnceWith(
      Q1,
      expect.objectContaining({ id: P1.id, prompt: `${P1.prompt} De relleno` }),
    );
  });

  it('elegir otra con cambios sin guardar pregunta antes, y quedarse no pierde nada', async () => {
    const me = user();
    open(TWO);
    await loaded();
    expect(inList(P1.prompt)).toHaveAttribute('aria-current', 'true');
    await me.type(prompt(), ' De relleno');
    await me.click(inList(P2.prompt));
    expect(await screen.findByText(copy.switchBody)).toBeVisible();
    await me.click(screen.getByRole('button', { name: text.unsaved.stay }));
    expect(prompt()).toHaveValue(`${P1.prompt} De relleno`);
    await me.click(inList(P2.prompt));
    await me.click(await screen.findByRole('button', { name: copy.switchLeave }));
    await waitFor(() => {
      expect(prompt()).toHaveValue(P2.prompt);
    });
    // Sin cambios no pregunta nada
    await me.click(inList(P1.prompt));
    expect(prompt()).toHaveValue(P1.prompt);
    expect(screen.queryByText(copy.switchBody)).toBeNull();
  });

  it('el menú de una la sube, la baja y la borra con confirmación', async () => {
    const me = user();
    const { api, world } = open(TWO);
    await loaded();
    const more = async (place: number) => {
      await me.click(screen.getByRole('button', { name: copy.questionMenuFor(place) }));
      return within(await screen.findByRole('menu'));
    };
    let items = await more(1);
    expect(items.getByRole('menuitem', { name: copy.moveUp })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await me.click(items.getByRole('menuitem', { name: copy.moveDown }));
    await waitFor(() => {
      expect(api.reorderQuestions).toHaveBeenCalledWith(Q1, [P2.id, P1.id]);
    });
    items = await more(1);
    await me.click(items.getByRole('menuitem', { name: copy.deleteQuestion }));
    const ask = await screen.findByRole('alertdialog');
    expect(api.deleteQuestion).not.toHaveBeenCalled();
    world.quiz = { ...TWO, questionCount: 1, questions: [P2] };
    await me.click(within(ask).getByRole('button', { name: words.questionDeleteConfirm }));
    expect(await screen.findByText(words.questionDeleted)).toBeVisible();
    expect(api.deleteQuestion).toHaveBeenCalledWith(P1.id);
    // Era la abierta. Sigue la que toma su lugar
    await waitFor(() => {
      expect(prompt()).toHaveValue(P2.prompt);
    });
    // Su menú se fue con ella, así que el foco pasa a la que queda
    await waitFor(() => {
      expect(prompt()).toHaveFocus();
    });
  });

  it('con el dedo, borrar una no lleva el foco al texto de la que sigue, para no sacar el teclado', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(pointer: coarse)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const me = user();
    const { world } = open(TWO);
    const title = await loaded();
    await me.click(screen.getByRole('button', { name: copy.questionMenuFor(1) }));
    await me.click(await screen.findByRole('menuitem', { name: copy.deleteQuestion }));
    world.quiz = { ...TWO, questionCount: 1, questions: [P2] };
    await me.click(await screen.findByRole('button', { name: words.questionDeleteConfirm }));
    await waitFor(() => {
      expect(prompt()).toHaveValue(P2.prompt);
    });
    await waitFor(() => {
      expect(title).toHaveFocus();
    });
    expect(screen.getByText(words.questionDeleted)).toBeVisible();
  });

  it('con intentos de alumnos el tipo no se cambia, y lo dice', async () => {
    const me = user();
    open({ ...TWO, hasAttempts: true });
    await loaded();
    expect(await screen.findByText(words.attemptsNote)).toBeVisible();
    expect(screen.getByText(words.lockedKind)).toBeVisible();
    for (const kind of screen.getAllByRole('radio', { name: /./ }).slice(0, 4)) {
      expect(kind).toBeDisabled();
    }
    // Una nueva sí elige el suyo
    await me.click(screen.getByRole('button', { name: words.newQuestion }));
    expect(screen.queryByText(words.lockedKind)).toBeNull();
    // Y no se puede borrar
    expect((await menu(me)).queryByRole('menuitem', { name: copy.deleteItem })).toBeNull();
  });

  it('salir con una pregunta a medias pregunta antes', async () => {
    const me = user();
    open(TWO);
    await loaded();
    await me.type(prompt(), ' De relleno');
    await me.click(screen.getByRole('link', { name: copy.backToLesson }));
    expect(await screen.findByText(text.unsaved.title)).toBeVisible();
    await me.click(screen.getByRole('button', { name: text.unsaved.leave }));
    expect(await screen.findByText('La pantalla de la clase')).toBeVisible();
  });
});

describe('lo demás de un cuestionario', () => {
  it('Volver regresa a donde se abrió, con lo de dónde se llegó', async () => {
    const me = user();
    const first = open();
    await loaded();
    await me.click(screen.getByRole('link', { name: copy.backToLesson }));
    expect(first.where()).toMatchObject({
      pathname: text.lessonScreenPath(S1, L1),
      search: '?vista=cuestionarios',
      state: FROM,
    });
    cleanup();
    // El de una unidad lleva de vuelta su unidad, para que el curso la abra
    const second = open(QUIZ, { at: text.quizScreenPath(S1, Q1, 'block', B1) });
    await loaded();
    await me.click(screen.getByRole('link', { name: copy.backToCourse }));
    expect(second.where()).toMatchObject({
      pathname: text.subjectPath(S1),
      search: `?unidad=${B1}`,
      state: FROM,
    });
    cleanup();
    // El de todo el curso se abrió en la pestaña Cuestionarios del curso
    const third = open(QUIZ, { at: text.quizScreenPath(S1, Q1, 'subject', S1) });
    await loaded();
    await me.click(screen.getByRole('link', { name: copy.backToCourse }));
    expect(third.where()).toMatchObject({
      pathname: text.subjectPath(S1),
      search: '?vista=cuestionarios',
      state: FROM,
    });
  });

  it('borrar un borrador de una unidad también regresa a su unidad', async () => {
    const me = user();
    const { where } = open(TWO, { at: text.quizScreenPath(S1, Q1, 'block', B1) });
    await loaded();
    await me.click((await menu(me)).getByRole('menuitem', { name: copy.deleteItem }));
    await me.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: text.deleteConfirm,
      }),
    );
    expect(await screen.findByText('La página del curso')).toBeVisible();
    expect(where()).toMatchObject({ search: `?unidad=${B1}`, state: FROM });
  });

  it('el tiempo límite va con el nombre y se revisa antes de mandarlo', async () => {
    const me = user();
    const { api } = open();
    await loaded();
    expect(await screen.findByText(words.noLimit)).toBeVisible();
    await me.click((await menu(me)).getByRole('menuitem', { name: words.dataTitle }));
    const limit = await screen.findByLabelText(words.timeLabel);
    const save = screen.getByRole('button', { name: copy.dataSave });
    expect(save).toBeDisabled();
    await me.type(limit, '999');
    await me.click(save);
    expect(await screen.findByText(text.hints.invalid_time as string)).toBeVisible();
    expect(api.updateQuiz).not.toHaveBeenCalled();
    await me.clear(limit);
    await me.type(limit, '20');
    await me.click(save);
    await waitFor(() => {
      expect(api.updateQuiz).toHaveBeenCalledWith(Q1, 'Repaso', 1200);
    });
    await waitFor(() => {
      expect(screen.queryByLabelText(words.timeLabel)).toBeNull();
    });
  });

  it('cambiar solo el nombre no redondea un tiempo límite con segundos', async () => {
    const me = user();
    const { api } = open({ ...QUIZ, timeLimitSeconds: 90 });
    await loaded();
    await me.click((await menu(me)).getByRole('menuitem', { name: words.dataTitle }));
    await me.type(await screen.findByLabelText(words.titleLabel), ' general');
    await me.click(screen.getByRole('button', { name: copy.dataSave }));
    await waitFor(() => {
      expect(api.updateQuiz).toHaveBeenCalledWith(Q1, 'Repaso general', 90);
    });
  });

  it('sin preguntas no se publica, y dice qué falta', async () => {
    open();
    await loaded();
    const publish = await screen.findByRole('button', { name: text.publishFor('Repaso') });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAccessibleDescription(copy.noQuestions);
  });

  it('si la base no deja publicarlo, dice por qué', async () => {
    const me = user();
    const { api } = open(TWO, {
      setQuizStatus: () => Promise.resolve(fail('invalid', 'needs_questions')),
    });
    await loaded();
    await me.click(await screen.findByRole('button', { name: text.publishFor('Repaso') }));
    expect(await screen.findByText(text.hints.needs_questions as string)).toBeVisible();
    expect(api.setQuizStatus).toHaveBeenCalledWith(Q1, 'published');
  });

  it('publicar lo dice y el foco pasa al nombre, porque el botón se va', async () => {
    const me = user();
    const { world } = open(TWO, {
      setQuizStatus: (_id: string, status: string) => {
        world.quiz = { ...TWO, status };
        return Promise.resolve(ok(status));
      },
    });
    const title = await loaded();
    await me.click(await screen.findByRole('button', { name: text.publishFor('Repaso') }));
    expect(await screen.findByText(copy.published)).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: text.publishFor('Repaso') })).toBeNull();
    });
    expect(screen.getByText(text.statusesMasculine.published)).toBeVisible();
    await waitFor(() => {
      expect(title).toHaveFocus();
    });
  });

  describe('publicar con una pregunta a medias', () => {
    const ask = copy.publishAsk;
    async function halfway(overrides: Parameters<typeof fakeApi>[0] = {}) {
      const me = user();
      const shown = open(TWO, overrides);
      await loaded();
      await me.type(prompt(), ' De relleno');
      await me.click(screen.getByRole('button', { name: text.publishFor('Repaso') }));
      const question = await screen.findByRole('dialog', { name: text.unsaved.title });
      expect(question).toHaveAccessibleDescription(ask.body);
      expect(shown.api.setQuizStatus).not.toHaveBeenCalled();
      return { me, question, ...shown };
    }

    it('pregunta antes, y puede publicar lo que ya estaba guardado sin perder lo escrito', async () => {
      const { me, api } = await halfway();
      await me.click(screen.getByRole('button', { name: ask.skip }));
      expect(await screen.findByText(copy.published)).toBeVisible();
      expect(api.setQuizStatus).toHaveBeenCalledWith(Q1, 'published');
      expect(api.saveQuestion).not.toHaveBeenCalled();
      expect(prompt()).toHaveValue(`${P1.prompt} De relleno`);
    });

    it('si el servidor no lo acepta, el foco regresa al botón de publicar', async () => {
      let answer: (value: unknown) => void = () => undefined;
      const { me } = await halfway({
        setQuizStatus: () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      });
      await me.click(screen.getByRole('button', { name: ask.skip }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      const publish = screen.getByRole('button', { name: text.publishFor('Repaso') });
      expect(publish).toHaveFocus();
      expect(publish).toHaveAttribute('aria-disabled', 'true');
      act(() => {
        answer(fail('network'));
      });
      expect(await screen.findByText(text.failed.network)).toBeVisible();
      expect(publish).toHaveFocus();
    });

    it('o guardarla y publicar, en ese orden', async () => {
      const order: string[] = [];
      const { me } = await halfway({
        saveQuestion: () => {
          order.push('guardar');
          return Promise.resolve(ok(P1.id));
        },
        setQuizStatus: () => {
          order.push('publicar');
          return Promise.resolve(ok('published'));
        },
      });
      await me.click(screen.getByRole('button', { name: ask.save }));
      expect(await screen.findByText(copy.published)).toBeVisible();
      expect(order).toEqual(['guardar', 'publicar']);
    });

    it('si a la pregunta le falta algo no publica, y dice qué', async () => {
      const me = user();
      const { api } = open(TWO);
      await loaded();
      await me.clear(prompt());
      // Desde la otra pestaña la pregunta a medias no se ve
      await me.click(screen.getByRole('tab', { name: copy.results }));
      await me.click(screen.getByRole('button', { name: text.publishFor('Repaso') }));
      await me.click(await screen.findByRole('button', { name: ask.save }));
      expect(await screen.findByText(ask.stopped)).toBeVisible();
      // El aviso ya existe antes de que la pestaña de Preguntas vuelva a verse, así que se espera a que se vea
      await waitFor(() => {
        expect(screen.getByText(words.needPrompt)).toBeVisible();
      });
      expect(api.setQuizStatus).not.toHaveBeenCalled();
      expect(api.saveQuestion).not.toHaveBeenCalled();
    });
  });

  const PUBLISHED = { ...TWO, status: 'published' };

  it('esconder dice que los alumnos ya no lo pueden empezar, no que lo siguen viendo', async () => {
    const me = user();
    const { api } = open(PUBLISHED);
    await loaded();
    await me.click((await menu(me)).getByRole('menuitem', { name: text.hide }));
    // Antes de esconderlo ya dice qué pasa
    const ask = await screen.findByRole('alertdialog');
    expect(within(ask).getByText(copy.hideBody)).toBeVisible();
    expect(api.setQuizStatus).not.toHaveBeenCalled();
    await me.click(within(ask).getByRole('button', { name: text.hideConfirm }));
    await waitFor(() => {
      expect(api.setQuizStatus).toHaveBeenCalledWith(Q1, 'hidden');
    });
    expect(await screen.findByText(words.hidden)).toBeVisible();
    expect(words.hidden).not.toBe(text.hidden);
    expect(screen.queryByText(text.hidden)).toBeNull();
    // Este no tiene tiempo límite. Con 20270209000002 quien ya lo había abierto lo envía hasta 24 horas después, así que
    // ningún texto dice que solo termina quien iba en un intento con tiempo
    expect(PUBLISHED.timeLimitSeconds).toBeNull();
    for (const said of [words.hidden, copy.hideBody]) {
      expect(said).not.toMatch(/intento con tiempo/);
      expect(said).toMatch(/24 horas/);
    }
  });

  it('si es lo único que tiene la clase, la base no deja esconderlo y el aviso dice por qué', async () => {
    const me = user();
    open(PUBLISHED, { setQuizStatus: () => Promise.resolve(fail('invalid', 'last_content')) });
    await loaded();
    await me.click((await menu(me)).getByRole('menuitem', { name: text.hide }));
    await me.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: text.hideConfirm,
      }),
    );
    // Con su propio texto, no con el genérico de «Revisa los datos»
    const hint = text.hints.last_content;
    expect(hint).toBeTruthy();
    expect(await screen.findByText(hint as string)).toBeVisible();
    expect(screen.queryByText(text.failed.invalid)).toBeNull();
  });

  it('borrar un borrador regresa a la clase sin preguntar por lo que se estaba escribiendo', async () => {
    const me = user();
    const { api } = open(TWO);
    await loaded();
    await me.type(prompt(), ' De relleno');
    await me.click((await menu(me)).getByRole('menuitem', { name: copy.deleteItem }));
    await me.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: text.deleteConfirm,
      }),
    );
    expect(await screen.findByText('La pantalla de la clase')).toBeVisible();
    expect(api.deleteQuiz).toHaveBeenCalledWith(Q1);
    expect(screen.queryByText(text.unsaved.title)).toBeNull();
  });
});

describe('los resultados de un cuestionario', () => {
  const ROW = {
    id: Q1,
    title: 'Repaso',
    status: 'published',
    scope: 'lesson',
    questionCount: 2,
    subjectId: S1,
    subjectTitle: 'Anatomía',
    blockTitle: 'Tórax',
    lessonTitle: 'Corazón',
    attempts: 12,
    students: 9,
    lateAttempts: 2,
    calibrating: false,
    average: 74.5,
  };
  const answers = (
    question: { id: string; kind: string; prompt: string },
    at: number,
    pct: number,
  ) => ({
    id: question.id,
    position: at,
    kind: question.kind,
    prompt: question.prompt,
    open: false,
    graded: 10,
    correct: pct / 10,
    unanswered: 0,
    correctPct: pct,
  });
  const at = `${text.quizScreenPath(S1, Q1, 'lesson', L1)}&vista=resultados`;
  const PUBLISHED = { ...TWO, status: 'published', hasAttempts: true };
  const results = (row: Record<string, unknown> | null) => ({
    listQuizResults: () =>
      Promise.resolve(ok({ minAttempts: 5, quizzes: row === null ? [] : [row] })),
  });

  it('dicen cuántos, el promedio y qué se falla más, con su respuesta correcta y cómo corregirla', async () => {
    const me = user();
    const { api, where } = open(PUBLISHED, {
      at,
      ...results(ROW),
      getQuizResult: () =>
        Promise.resolve(
          ok({
            minAttempts: 5,
            attempts: 10,
            calibrating: false,
            questions: [answers(P1, 1, 90), answers(P2, 2, 30)],
          }),
        ),
    });
    await loaded();
    const table = await screen.findByRole('table');
    expect(api.listQuizResults).toHaveBeenCalledWith(S1);
    const numbers = screen.getByRole('region', { name: copy.results });
    expect(numbers).toHaveTextContent(`${text.results.countAttempts}12${text.results.late(2)}`);
    expect(numbers).toHaveTextContent(`${text.results.countStudents}9`);
    expect(numbers).toHaveTextContent(`${text.results.countAverage}74.5`);
    const [, worst, best] = within(table).getAllByRole('row');
    expect(worst).toHaveTextContent(P2.prompt);
    expect(worst).toHaveTextContent(words.trueLabel);
    expect(best).toHaveTextContent(P1.prompt);
    expect(best).toHaveTextContent('Cuatro');
    await me.click(screen.getByRole('button', { name: text.results.editFor(2) }));
    await waitFor(() => {
      expect(prompt()).toHaveValue(P2.prompt);
    });
    expect(prompt()).toBeVisible();
    expect(where().search).toBe(`?clase=${L1}`);
  });

  it('mientras calibra no da promedio, y dice cuántos faltan según el servidor', async () => {
    open(PUBLISHED, {
      at,
      ...results({ ...ROW, attempts: 3, lateAttempts: 1, calibrating: true, average: null }),
    });
    await loaded();
    expect(await screen.findByText(text.results.calibratingHint(2, 5))).toBeVisible();
    expect(screen.getByText(text.results.calibrating)).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('un borrador dice cuándo habrá, sin pedirle nada al servidor', async () => {
    const { api } = open(TWO, { at });
    await loaded();
    expect(await screen.findByText(text.results.draft)).toBeVisible();
    expect(api.listQuizResults).not.toHaveBeenCalled();
  });

  it('si la función todavía no está en el servidor lo dice claro', async () => {
    open(PUBLISHED, {
      at,
      listQuizResults: () => Promise.resolve(fail('invalid', SERVER_UPDATE_NEEDED)),
    });
    await loaded();
    expect(await screen.findByText(text.results.updateNeeded)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.retry })).toBeNull();
  });

  it('ver los resultados no pierde la pregunta a medias', async () => {
    const me = user();
    open(PUBLISHED, results(null));
    await loaded();
    await me.type(prompt(), ' De relleno');
    await me.click(screen.getByRole('tab', { name: copy.results }));
    expect(await screen.findByText(text.results.missing)).toBeVisible();
    expect(screen.queryByText(text.unsaved.title)).toBeNull();
    await act(() => Promise.resolve());
    await me.click(screen.getAllByRole('tab')[0] as HTMLElement);
    expect(prompt()).toHaveValue(`${P1.prompt} De relleno`);
  });
});
