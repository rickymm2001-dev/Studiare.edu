// @vitest-environment jsdom
// De Repasar a la sesión de pregrado, en su propia pantalla. El avance arriba, el vencimiento y la fuente de la tarjeta,
// los cuatro botones con su tecla, editar en el mismo lugar y el Pomodoro. Lo demás de la sesión está en
// session/ReviewSessionScreen.test.tsx y lo del ENARM en tests/enarm-en-pausa
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import type { DataApi } from '@/data/context';
import { newId } from '@/data/testing/fixtures';
import { seedManualCards, seedOverdueCards } from '@/data/testing/seedCards';
import type { User } from '@/data/schemas/people';
import { ensureCourseDecks, saveLessonCard, type LessonContext } from '@/data/usecases/lessonStudy';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { reviewPresetState, startReviewState } from './reviewPreset';
import { pastTapGuard } from './testing/pastTapGuard';

// El confeti usa un canvas que jsdom no trae
vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));

vi.setConfig({ testTimeout: 30_000 });

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

const NOW = '2026-10-01T15:00:00.000Z';

/** Una tarjeta generada con su frase de la fuente y el nombre del texto del alumno */
function seedSourcedCard() {
  return async (api: DataApi, user: User) => {
    const deckId = newId();
    const noteId = newId();
    await api.repos.decks.put({
      id: deckId,
      name: 'Mazo generado',
      description: '',
      ownerId: user.id,
      origin: 'generated',
      visibility: 'private',
      isDemo: false,
      createdAt: NOW,
    });
    await api.repos.notes.put({
      id: noteId,
      deckId,
      tags: [],
      origin: 'generated',
      editorialStatus: 'draft',
      sourceQuote: 'Si el potasio es menor de 3.3 se difiere la insulina',
      sourceQuestionVersionId: null,
      sourceTitle: 'Mis apuntes de endocrino',
      isDemo: false,
      createdAt: NOW,
      kind: 'basic',
      front: '<p>¿Primer paso en cetoacidosis con potasio bajo?</p>',
      back: '<p>Reponer potasio</p>',
    });
    await api.repos.cards.put({ id: newId(), noteId, deckId, ordinal: 0, createdAt: NOW });
  };
}

async function start(typing: ReturnType<typeof userEvent.setup>, count: number) {
  await typing.click(
    await screen.findByRole('button', { name: t.reviewSetup.start(count) }, { timeout: 10_000 }),
  );
  await screen.findByRole('button', { name: t.review.show }, { timeout: 10_000 });
}

const rating = (value: keyof typeof t.review.ratings) =>
  screen.getByRole('button', { name: new RegExp(`^${t.review.ratings[value]}`) });

describe('la sesión de repaso con el diseño de la portada (D-150)', () => {
  it('lleva el avance y el renglón de la anterior, que cambian al calificar', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 3, suspended: 0 });
      },
    });
    await start(typing, 3);
    expect(app.router.state.location.pathname).toBe(shellNavText.paths.reviewSession);
    // En la sesión no hay menú ni pestañas que distraigan. Arriba va solo el avance con su barra
    expect(screen.queryByRole('navigation', { name: t.studyTabs.label })).toBeNull();
    expect(screen.queryByRole('navigation', { name: t.nav.label })).toBeNull();
    expect(screen.getByText(t.review.progress(1, 3))).toBeVisible();
    const bar = screen.getByRole('progressbar', { name: t.review.progressLabel });
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '3');
    expect(screen.getByRole('heading', { level: 1, name: t.screens.review.title })).toBeVisible();
    expect(screen.queryByText(/^La anterior/)).toBeNull();

    // La respuesta sale en su lugar y los cuatro botones llevan nombre, tecla e intervalo
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    await pastTapGuard();
    expect(screen.getByRole('group', { name: t.review.answer })).toBeVisible();
    expect(rating('again')).toHaveAccessibleName(/^Otra vez en \d/);
    expect(rating('good')).toHaveAccessibleName(/^Bien en \d/);
    await typing.click(rating('good'));

    expect(await screen.findByText(t.review.progress(2, 3))).toBeVisible();
    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByText(/^La anterior, Bien, vuelve en \d/)).toBeVisible();

    // Otra vez regresa la tarjeta al final. En pregrado no pregunta la causa y sigue con la siguiente
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    await pastTapGuard();
    await typing.click(rating('again'));
    expect(await screen.findByText(t.review.progress(3, 4))).toBeVisible();
    expect(screen.getByText(/^La anterior, Otra vez, vuelve en \d/)).toBeVisible();
    expect(screen.queryByText(t.review.causeQuestion)).toBeNull();
    expect(await screen.findByRole('button', { name: t.review.show })).toBeVisible();
  });

  it('un doble toque en la calificación cuenta un solo repaso', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 3, suspended: 0 });
      },
    });
    await start(typing, 3);
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    const good = rating('good');
    fireEvent.click(good);
    fireEvent.click(good);
    expect(await screen.findByText(t.review.progress(2, 3))).toBeVisible();
    const events = await app.api.repos.events.query({ userId: app.user.id });
    expect(events.filter((event) => event.type === 'card_reviewed')).toHaveLength(1);
  });

  it('el cierre de la sesión cuenta también la última tarjeta calificada', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 1, suspended: 0 });
      },
    });
    await start(typing, 1);
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    await pastTapGuard();
    await typing.click(rating('good'));
    const current = app;
    await waitFor(async () => {
      const events = await current.api.repos.events.query({ userId: current.user.id });
      const ended = events.find((event) => event.type === 'session_ended');
      expect(ended?.payload).toMatchObject({ items: 1 });
    });
  });

  it('dice desde cuándo venció la tarjeta y cita la fuente de una tarjeta generada', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedOverdueCards(api, user, { overdue: 1, daysLate: 3 });
      },
    });
    await start(typing, 1);
    expect(await screen.findByText(t.review.overdueSince(3))).toBeVisible();
    // Una tarjeta nueva no vence, así que no lo dice
    cleanup();
    await resetApp(app.api);
    app = await renderApp(SCREENS.review.path, { seed: seedSourcedCard() });
    await start(typing, 1);
    expect(screen.queryByText(/^Vencida hace/)).toBeNull();
    // La frase literal de la fuente aparece solo con la respuesta, con el nombre del texto
    expect(screen.queryByText(/Mis apuntes de endocrino/)).toBeNull();
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    expect(
      screen.getByText(
        `${t.review.sourceLabel} “Si el potasio es menor de 3.3 se difiere la insulina” (Mis apuntes de endocrino)`,
      ),
    ).toBeVisible();
  });

  it('editar cambia la tarjeta en su mismo lugar y cancelar la deja como estaba', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 2, suspended: 0 });
      },
    });
    await start(typing, 2);
    await typing.click(screen.getByRole('button', { name: t.review.actions.edit }));
    const editor = await screen.findByRole('form', { name: reviewStudyText.session.editing });
    expect(screen.queryByRole('dialog')).toBeNull();
    await typing.click(within(editor).getByRole('button', { name: t.decks.editor.cancel }));
    // Se queda en la primera tarjeta, sin calificar nada, con el foco de vuelta en ella
    expect(screen.getByText(t.review.progress(1, 2))).toBeVisible();
    expect(screen.getByText('Pregunta 1')).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('group', { name: reviewStudyText.session.question })).toHaveFocus();
    });

    await typing.keyboard('e');
    const front = await screen.findByRole('textbox', { name: t.decks.editor.front });
    expect(front).toHaveFocus();
    await typing.clear(front);
    await typing.type(front, 'Pregunta corregida');
    // Lo que se escribe no dispara los atajos de la sesión
    expect(screen.getByRole('form', { name: reviewStudyText.session.editing })).toBeVisible();
    await typing.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => {
      expect(screen.queryByRole('form', { name: reviewStudyText.session.editing })).toBeNull();
    });
    expect(screen.getByText('Pregunta corregida')).toBeVisible();
    expect(screen.getByText(t.review.progress(1, 2))).toBeVisible();
    const events = await app.api.repos.events.query({ userId: app.user.id });
    expect(events.some((event) => event.type === 'card_reviewed')).toBe(false);
  });

  it('una tarjeta generada no ofrece editarla', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, { seed: seedSourcedCard() });
    await start(typing, 1);
    expect(screen.queryByRole('button', { name: t.review.actions.edit })).toBeNull();
    expect(screen.getByRole('button', { name: reviewStudyText.session.more })).toBeVisible();
  });

  it('el Pomodoro arranca, se pausa y sigue sin salir del repaso', async () => {
    const typing = userEvent.setup();
    const text = reviewStudyText.session;
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 1, suspended: 0 });
      },
    });
    await start(typing, 1);
    await typing.click(screen.getByRole('button', { name: text.pomodoro(25) }));
    await typing.click(
      await screen.findByRole('button', { name: new RegExp(`^${text.pomodoroPause}`) }),
    );
    expect(
      await screen.findByRole('button', { name: new RegExp(`^${text.pomodoroResume}`) }),
    ).toBeVisible();
    const events = await app.api.repos.events.query({ userId: app.user.id });
    expect(events.some((event) => event.type === 'pomodoro_started')).toBe(true);
    // El repaso sigue en su lugar
    expect(screen.getByRole('button', { name: t.review.show })).toBeVisible();
  });

  it('Repasar de Inicio abre la sesión de hoy con todos los mazos, y Atrás regresa a Inicio sin reabrirla', async () => {
    app = await renderApp(SCREENS.home.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 2, suspended: 0 });
        await seedManualCards(api, user, { count: 1, suspended: 0 });
      },
    });
    const { router } = app;
    fireEvent.click(
      await screen.findByRole('link', { name: 'Repasar 3 tarjetas' }, { timeout: 15_000 }),
    );
    expect(
      await screen.findByText(t.review.progress(1, 3), undefined, { timeout: 15_000 }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe(shellNavText.paths.reviewSession);
    await act(() => router.navigate(-1));
    expect(
      await screen.findByRole('link', { name: 'Repasar 3 tarjetas' }, { timeout: 15_000 }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe(SCREENS.home.path);
  });

  it('Repasar de un mazo abre la sesión solo con sus tarjetas', async () => {
    let second = '';
    app = await renderApp(SCREENS.home.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 2, suspended: 0 });
        second = (await seedOverdueCards(api, user, { overdue: 1 })).deckId;
      },
    });
    const { router } = app;
    await screen.findByRole('link', { name: 'Repasar 3 tarjetas' }, { timeout: 15_000 });
    await act(() =>
      router.navigate(SCREENS.review.path, {
        state: reviewPresetState({ mode: 'today', unitId: second, start: true }),
      }),
    );
    expect(
      await screen.findByText(t.review.progress(1, 1), undefined, { timeout: 15_000 }),
    ).toBeVisible();
  });

  it('Repasar las de una clase abre la sesión solo con ellas, aunque su mazo vaya dentro del curso', async () => {
    const lesson = (id: string, title: string): LessonContext => ({
      lessonId: id,
      blockId: '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
      courseTitle: 'Anatomía 1',
      lessonTitle: title,
      subjectName: 'Anatomía',
    });
    let lessonDeckId = '';
    app = await renderApp(SCREENS.home.path, {
      seed: async (api, user) => {
        const first = lesson('3f2b8c1e-5a4d-4e7f-9b1a-2c3d4e5f6a7b', 'Plexo braquial');
        const second = lesson('4f2b8c1e-5a4d-4e7f-9b1a-2c3d4e5f6a7b', 'Plexo lumbar');
        for (const [context, front] of [
          [first, 'Deltoides'],
          [second, 'Cuádriceps'],
          [second, 'Psoas'],
        ] as const) {
          await saveLessonCard(api, user, context, { kind: 'basic', front, back: 'Nervio' }, null);
        }
        lessonDeckId = (await ensureCourseDecks(api, user, first)).lessonDeckId;
      },
    });
    const { router } = app;
    await screen.findByRole('link', { name: 'Repasar 3 tarjetas' }, { timeout: 15_000 });
    await act(() =>
      router.navigate(SCREENS.review.path, { state: startReviewState(lessonDeckId) }),
    );
    expect(
      await screen.findByText(t.review.progress(1, 1), undefined, { timeout: 15_000 }),
    ).toBeVisible();
    expect(screen.getByText('Deltoides')).toBeVisible();
  });

  it('si ya no hay tarjetas para hoy, la petición de empezar se queda en Repasar', async () => {
    app = await renderApp(SCREENS.home.path);
    const { router } = app;
    await act(() =>
      router.navigate(SCREENS.review.path, {
        state: reviewPresetState({ mode: 'today', unitId: null, start: true }),
      }),
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
    expect(router.state.location.pathname).toBe(SCREENS.review.path);
  });
});
