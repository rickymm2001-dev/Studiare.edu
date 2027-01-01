// @vitest-environment jsdom
// Las fallas del cuestionario de una clase se vuelven tarjetas, una sola vez, sin duplicar al reintentar, con
// deshacer, y sin hacer nada si el ajuste está apagado, no hay herramientas o no hay contexto de clase
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { usePreferences, DEFAULT_PREFERENCES } from '@/app/preferences';
import type { QuizQuestion, QuizResult } from '@/data/catalog/quizzes';
import { DataProvider } from '@/data/DataProvider';
import { useDataApi, type DataApi } from '@/data/context';
import { isLive } from '@/data/schemas/decks';
import { UserSettingsSchema, type User } from '@/data/schemas/people';
import { errorOwnerKey } from '@/data/usecases/errorCards';
import { lessonStudyIds, type LessonContext } from '@/data/usecases/lessonStudy';
import { makeUser } from '@/data/testing/fixtures';
import { assessmentText } from '@/i18n/lanes/assessment';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import { presetFromRouteState } from '../review/reviewPreset';
import { accessEntry, NOW } from '../store/testFixtures';
import { QuizMistakeCards } from './QuizMistakeCards';
import { QuizResultView } from './QuizResultView';

const text = lessonStudyLaneText.quizMistakes;
const ctx: LessonContext = {
  lessonId: '3f2b8c1e-5a4d-4e7f-9b1a-2c3d4e5f6a7b',
  blockId: '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
  courseTitle: 'Anatomía 1',
  lessonTitle: 'Plexo braquial',
  subjectName: 'Anatomía',
};
const quiz = { id: '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f', title: 'Cuestionario del plexo' };
const Q = {
  bad: '10000000-0000-4000-8000-000000000001',
  blank: '10000000-0000-4000-8000-000000000002',
  good: '10000000-0000-4000-8000-000000000003',
  open: '10000000-0000-4000-8000-000000000004',
  fill: '10000000-0000-4000-8000-000000000005',
};
const questions: QuizQuestion[] = [
  {
    id: Q.bad,
    kind: 'single',
    prompt: '¿Qué nervio inerva el deltoides?',
    options: [
      { id: 'a', text: 'Axilar' },
      { id: 'b', text: 'Radial' },
    ],
    graded: true,
  },
  {
    id: Q.blank,
    kind: 'single',
    prompt: '¿Qué raíz forma el nervio musculocutáneo?',
    options: [
      { id: 'a', text: 'C5 a C7' },
      { id: 'b', text: 'C8 a T1' },
    ],
    graded: true,
  },
  {
    id: Q.good,
    kind: 'single',
    prompt: 'Acertada',
    options: [{ id: 'a', text: 'Sí' }],
    graded: true,
  },
  { id: Q.open, kind: 'fill_blank', prompt: 'Abierta', options: [], graded: false },
  {
    id: Q.fill,
    kind: 'fill_blank',
    prompt: 'El nervio mediano pasa por el túnel del',
    options: [],
    graded: true,
  },
];
const result = (attemptId = '20000000-0000-4000-8000-000000000001'): QuizResult => ({
  attemptId,
  score: 25,
  correctCount: 1,
  gradedCount: 4,
  openCount: 1,
  late: false,
  results: [
    {
      questionId: Q.bad,
      status: 'incorrect',
      correct: ['a'],
      explanation: 'Sale del fascículo posterior.',
    },
    { questionId: Q.blank, status: 'unanswered', correct: ['a'], explanation: '' },
    { questionId: Q.good, status: 'correct', correct: null, explanation: '' },
    { questionId: Q.open, status: 'open', correct: null, explanation: '' },
    {
      questionId: Q.fill,
      status: 'incorrect',
      correct: ['carpo', 'túnel del carpo'],
      explanation: '',
    },
  ],
});

const granted: MyAccessResult = { ok: true, access: [accessEntry()] };
const none: MyAccessResult = { ok: true, access: [] };
const toolsOptions = (reply: MyAccessResult) => ({
  load: () => Promise.resolve(reply),
  now: () => NOW,
});

let captured: DataApi | undefined;
afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 50));
  await captured?.deleteAllData?.();
  captured = undefined;
  usePreferences.setState(DEFAULT_PREFERENCES);
  localStorage.clear();
});

function Seeded({ user, children }: { user: User; children: ReactNode }) {
  const api = useDataApi();
  const [ready, setReady] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    captured = api;
    void api.repos.users.put(user).then(() => {
      setReady(true);
    });
  }, [api, user]);
  return ready ? <>{children}</> : null;
}

/** Lo que lleva la ruta a la que se llegó */
function RouteState() {
  return <span data-testid="ruta">{JSON.stringify(useLocation().state)}</span>;
}

function mount(ui: ReactNode, user: User = makeUser()) {
  usePreferences.setState({ sessionUserId: user.id });
  render(
    <DataProvider kind="real">
      <MemoryRouter>
        <Seeded user={user}>{ui}</Seeded>
        <RouteState />
      </MemoryRouter>
    </DataProvider>,
  );
  return user;
}

const cards = async () => {
  const api = captured as DataApi;
  const notes = (await api.repos.notes.listAll()).filter(isLive);
  return notes.filter((note) => note.sourceGuid?.startsWith('quiz:'));
};

describe('QuizMistakeCards', () => {
  it('Repasar empieza de una vez con el mazo de la clase, donde quedaron las fallas', async () => {
    const user = mount(
      <QuizMistakeCards
        context={ctx}
        quiz={quiz}
        questions={questions}
        result={result()}
        toolsOptions={toolsOptions(granted)}
      />,
    );
    const review = await screen.findByRole('link', { name: text.review });
    expect(review).toHaveAttribute('href', '/repasar');
    fireEvent.click(review);
    const { lessonDeckId } = lessonStudyIds(await errorOwnerKey(captured as DataApi, user.id), ctx);
    expect(
      presetFromRouteState(JSON.parse(screen.getByTestId('ruta').textContent || 'null')),
    ).toEqual({ mode: 'today', unitId: lessonDeckId, start: true });
  });

  it('vuelve tarjetas las incorrectas y las sin contestar, avisa y no toca acertadas ni abiertas', async () => {
    mount(
      <QuizMistakeCards
        context={ctx}
        quiz={quiz}
        questions={questions}
        result={result()}
        toolsOptions={toolsOptions(granted)}
      />,
    );
    const notice = await screen.findByRole('heading', { name: text.notice(3) });
    expect(notice).toBeVisible();
    expect(screen.getByRole('region', { name: text.notice(3) })).toContainElement(notice);
    expect(screen.getByRole('status')).toContainElement(notice);
    expect(screen.getByRole('link', { name: text.review })).toBeVisible();
    // Enseña cómo quedó una, con la clase y el enunciado de la primera falla
    expect(screen.getByText(ctx.lessonTitle)).toBeVisible();
    expect(screen.getByText('¿Qué nervio inerva el deltoides?')).toBeVisible();
    const made = await cards();
    expect(made).toHaveLength(3);
    const bad = made.find((note) => note.sourceGuid === `quiz:${Q.bad}`);
    expect(bad).toMatchObject({ kind: 'basic' });
    expect((bad as { front: string }).front).toContain('A. Axilar');
    expect((bad as { back: string }).back).toContain('Sale del fascículo posterior.');
    const fill = made.find((note) => note.sourceGuid === `quiz:${Q.fill}`);
    expect((fill as { back: string }).back).toContain('carpo / túnel del carpo');
  });

  it('un reintento con las mismas fallas no duplica tarjetas ni repite el aviso', async () => {
    const view = (attempt: string) => (
      <QuizMistakeCards
        context={ctx}
        quiz={quiz}
        questions={questions}
        result={result(attempt)}
        toolsOptions={toolsOptions(granted)}
      />
    );
    const user = mount(view('20000000-0000-4000-8000-000000000001'));
    await screen.findByText(text.notice(3));
    cleanup();
    // Otro intento del mismo cuestionario, con las mismas fallas, sobre la misma base
    render(
      <DataProvider kind="real">
        <MemoryRouter>{view('20000000-0000-4000-8000-000000000002')}</MemoryRouter>
      </DataProvider>,
    );
    usePreferences.setState({ sessionUserId: user.id });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(screen.queryByText(text.notice(3))).toBeNull();
    expect(await cards()).toHaveLength(3);
  });

  it('deshacer quita las tarjetas y lo dice', async () => {
    const actor = userEvent.setup();
    mount(
      <QuizMistakeCards
        context={ctx}
        quiz={quiz}
        questions={questions}
        result={result()}
        toolsOptions={toolsOptions(granted)}
      />,
    );
    await actor.click(await screen.findByRole('button', { name: text.undo }));
    expect(await screen.findByText(text.undone)).toBeVisible();
    expect(await cards()).toHaveLength(0);
  });

  it('con errorsToReview apagado no crea nada ni avisa', async () => {
    mount(
      <QuizMistakeCards
        context={ctx}
        quiz={quiz}
        questions={questions}
        result={result()}
        toolsOptions={toolsOptions(granted)}
      />,
      makeUser({ settings: UserSettingsSchema.parse({ errorsToReview: false }) }),
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.queryByText(/fallas se volvieron/)).toBeNull();
    expect(await cards()).toHaveLength(0);
  });

  it('sin herramientas abiertas no crea nada ni avisa', async () => {
    mount(
      <QuizMistakeCards
        context={ctx}
        quiz={quiz}
        questions={questions}
        result={result()}
        toolsOptions={toolsOptions(none)}
      />,
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.queryByText(/fallas se volvieron/)).toBeNull();
    expect(await cards()).toHaveLength(0);
  });
});

describe('QuizResultView y el contexto de clase', () => {
  const draft = {};
  const view = (withContext: boolean) => (
    <QuizResultView
      questions={questions}
      draft={draft}
      result={result()}
      onRetry={() => undefined}
      onBack={() => undefined}
      {...(withContext ? { lessonStudy: { context: ctx, quiz } } : {})}
    />
  );

  it('sin contexto de clase no hace nada', async () => {
    mount(view(false));
    await screen.findByRole('heading', { name: /Resultado/i });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.queryByText(/fallas se volvieron/)).toBeNull();
    expect(await cards()).toHaveLength(0);
  });

  it('con contexto y sin nube configurada crea las tarjetas una sola vez', async () => {
    mount(view(true));
    await waitFor(async () => {
      expect(await cards()).toHaveLength(3);
    });
    expect(await screen.findByText(text.notice(3))).toBeVisible();
  });
});

describe('QuizResultView y las fallas en el teléfono', () => {
  const view = (patch: Partial<QuizResult> = {}) => (
    <QuizResultView
      questions={questions}
      draft={{}}
      result={{ ...result(), ...patch }}
      onRetry={() => undefined}
      onBack={() => undefined}
    />
  );

  it('dice cuántas fallas son y baja a la primera con el foco en ella', async () => {
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled.push(this);
    };
    // La primera acertó, así que la primera falla es la segunda pregunta
    const [bad, blank, ...rest] = result().results;
    if (!bad || !blank) throw new Error('fixture');
    mount(view({ results: [{ ...bad, status: 'correct' }, blank, ...rest] }));
    const link = await screen.findByRole('button', {
      name: assessmentText.review.seeMistakes(2),
    });
    expect(link).toHaveTextContent('Ver mis 2 fallas');
    // En computadora la revisión está al lado, así que ahí no sale
    expect(link).toHaveClass('lg:hidden');
    fireEvent.click(link);
    const item = screen.getByText('¿Qué raíz forma el nervio musculocutáneo?').closest('li');
    expect(scrolled.at(-1)).toBe(item);
    expect(item?.querySelector('summary')).toHaveFocus();
  });

  it('con una sola falla lo dice en singular, y sin fallas no sale', async () => {
    const right = result().results.map((one) => ({ ...one, status: 'correct' as const }));
    const [first, ...others] = right;
    if (!first) throw new Error('fixture');
    mount(view({ results: [{ ...first, status: 'incorrect' }, ...others] }));
    expect(await screen.findByRole('button', { name: 'Ver mi falla' })).toBeVisible();
    cleanup();
    mount(view({ results: right }));
    await screen.findByRole('heading', { name: /Resultado/i });
    expect(screen.queryByRole('button', { name: /Ver mi/ })).toBeNull();
  });
});
