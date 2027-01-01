// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePreferences } from '@/app/preferences';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import type { DataApi } from '@/data/context';
import { newId } from '@/data/testing/fixtures';
import { seedManualCards } from '@/data/testing/seedCards';
import { changePlan } from '@/data/usecases/subscription';
import { UserSettingsSchema, type User } from '@/data/schemas/people';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { DEFAULT_APPEARANCE } from '@/ui/appearance';
import { pastTapGuard } from './testing/pastTapGuard';

// El confeti usa un canvas que jsdom no trae
vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));

// La primera prueba de la pantalla carga la app completa y con la suite entera tarda más de 5 s
vi.setConfig({ testTimeout: 30_000 });

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

const NOW = '2026-10-01T15:00:00.000Z';

/** Un mazo propio del alumno con una tarjeta básica, que siempre cuenta como seguido */
function seedDeck(isDemo: boolean) {
  return async (api: DataApi, user: User) => {
    const deckId = newId();
    const noteId = newId();
    await api.repos.decks.put({
      id: deckId,
      name: 'Mi mazo de prueba',
      description: '',
      ownerId: user.id,
      origin: 'manual',
      visibility: 'private',
      isDemo,
      createdAt: NOW,
    });
    await api.repos.notes.put({
      id: noteId,
      deckId,
      tags: [],
      origin: 'manual',
      editorialStatus: 'draft',
      sourceQuote: null,
      sourceQuestionVersionId: null,
      isDemo,
      createdAt: NOW,
      kind: 'basic',
      front: '<p>¿Cuál es el tratamiento de primera línea?</p>',
      back: '<p>Amoxicilina</p>',
    });
    await api.repos.cards.put({ id: newId(), noteId, deckId, ordinal: 0, createdAt: NOW });
  };
}

type Content =
  | { kind: 'basic_reverse'; front: string; back: string }
  | { kind: 'cloze'; text: string; extra: string };

/**
 * Un mazo propio con una sola nota de un tipo con varias cartas. Las cartas se crean en el orden de
 * ordinals y entran a la cola por su ID, así que la primera es la que sale. Las hermanas se
 * entierran para otro día, como en Anki
 */
function seedNoteDeck(content: Content, ordinals: readonly number[]) {
  return async (api: DataApi, user: User) => {
    const deckId = newId();
    const noteId = newId();
    await api.repos.decks.put({
      id: deckId,
      name: 'Mi mazo de prueba',
      description: '',
      ownerId: user.id,
      origin: 'manual',
      visibility: 'private',
      isDemo: false,
      createdAt: NOW,
    });
    await api.repos.notes.put({
      id: noteId,
      deckId,
      tags: [],
      origin: 'manual',
      editorialStatus: 'draft',
      sourceQuote: null,
      sourceQuestionVersionId: null,
      isDemo: false,
      createdAt: NOW,
      ...content,
    });
    for (const ordinal of ordinals) {
      await api.repos.cards.put({ id: newId(), noteId, deckId, ordinal, createdAt: NOW });
    }
  };
}

describe('pantalla de Repasar', () => {
  it('las tarjetas suspendidas no cuentan en el botón de empezar', async () => {
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 3, suspended: 1 });
      },
    });
    // De tres tarjetas una está suspendida, así que tocan dos
    expect(
      await screen.findByRole('button', { name: t.reviewSetup.start(2) }, { timeout: 10_000 }),
    ).toBeVisible();
  });

  it('con todo suspendido lo dice y lleva a Explorar, no a Mazos', async () => {
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 3, suspended: 3 });
      },
    });
    expect(
      await screen.findByText(t.review.allSuspendedTitle, undefined, { timeout: 10_000 }),
    ).toBeVisible();
    expect(screen.queryByText(t.review.noDecksTitle)).toBeNull();
    const link = screen.getByRole('link', { name: t.review.goToExplore });
    expect(link).toHaveAttribute('href', SCREENS.explore.path);
  });

  it('en pregrado, sin tarjetas lo dice y lleva a Apuntes, sin hablar de Simular ni de mazos del ENARM', async () => {
    app = await renderApp(SCREENS.review.path);
    expect(
      await screen.findByText(t.review.noCardsTitle, undefined, { timeout: 10_000 }),
    ).toBeVisible();
    expect(screen.getByText(t.review.noCardsBody)).toBeVisible();
    const link = screen.getByRole('link', { name: t.review.goToOutlines });
    expect(link).toHaveAttribute('href', SCREENS.outlines.path);
    expect(screen.queryByText(t.review.noDecksTitle)).toBeNull();
    expect(screen.queryByText(t.freePlan.catalog.reviewEmpty)).toBeNull();
    expect(screen.queryByText(t.review.noDecksBody)).toBeNull();
    expect(screen.queryByText(/Simular|Mis errores/)).toBeNull();
  });

  it('en pregrado, con un plan de pago tampoco sugiere seguir un mazo precargado', async () => {
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await changePlan(api, user, 'monthly');
      },
    });
    expect(
      await screen.findByText(t.review.noCardsBody, undefined, { timeout: 10_000 }),
    ).toBeVisible();
    expect(screen.queryByText(t.review.noDecksBody)).toBeNull();
    expect(screen.queryByText(t.freePlan.catalog.reviewEmpty)).toBeNull();
  });

  it('Repasar y Mazos son pestañas de una sola sección y Repasar es la activa aquí', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, { seed: seedDeck(false) });
    await screen.findByRole('button', { name: t.reviewSetup.start(1) }, { timeout: 10_000 });
    const tabs = screen.getByRole('navigation', { name: t.studyTabs.label });
    expect(within(tabs).getByRole('link', { name: t.studyTabs.review })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await typing.click(within(tabs).getByRole('link', { name: t.studyTabs.decks }));
    expect(
      await screen.findByRole('heading', { level: 1, name: t.screens.decks.title }),
    ).toBeVisible();
    const decksTabs = screen.getByRole('navigation', { name: t.studyTabs.label });
    expect(within(decksTabs).getByRole('link', { name: t.studyTabs.decks })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('la tarjeta que nació en una clase lleva de vuelta a su minuto', async () => {
    const typing = userEvent.setup();
    const lessonId = '0b9b3d1e-6a53-4c0e-9d0a-3f6f6a3f1c11';
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedDeck(false)(api, user);
        const [note] = await api.repos.notes.list();
        if (!note) throw new Error('falta la nota de prueba');
        await api.repos.notes.put({ ...note, lessonAt: { lessonId, part: 2, seconds: 307 } });
      },
    });
    await typing.click(
      await screen.findByRole('button', { name: t.reviewSetup.start(1) }, { timeout: 10_000 }),
    );
    await typing.click(
      await screen.findByRole(
        'button',
        { name: reviewStudyText.session.more },
        { timeout: 10_000 },
      ),
    );
    const link = await screen.findByRole('menuitem', {
      name: t.lanes.lessonStudy.review.seeInLesson('5:07'),
    });
    expect(link).toHaveAttribute('href', `/clase/${lessonId}?t=307&parte=2`);
  });

  it('ofrece repasar lo que toca y registra la calificación con su XP', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, { seed: seedDeck(false) });
    await typing.click(
      await screen.findByRole('button', { name: t.reviewSetup.start(1) }, { timeout: 10_000 }),
    );

    // Sin pregunta de confianza. Revela la respuesta y califica (D-087)
    expect(await screen.findByText('¿Cuál es el tratamiento de primera línea?')).toBeVisible();
    expect(screen.queryByText('Amoxicilina')).toBeNull();
    expect(screen.queryByRole('button', { name: t.review.confidence.sure })).toBeNull();
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    await pastTapGuard();
    expect(screen.getByText('Amoxicilina')).toBeVisible();
    await typing.click(
      screen.getByRole('button', { name: new RegExp(`^${t.review.ratings.good}`) }),
    );

    expect(await screen.findByText(t.review.doneTitle)).toBeVisible();
    // Los XP no se ven en ninguna pantalla de pregrado, así que el cierre solo cuenta las tarjetas
    expect(screen.getByText(t.b7.focusMode.reviewDone(1))).toBeVisible();
    expect(screen.queryByText(t.review.doneBody(1, 0))).toBeNull();
    expect(screen.queryByText(/XP/)).toBeNull();
    const { api, user } = app;
    await waitFor(async () => {
      const events = await api.repos.events.query({ userId: user.id });
      const reviewed = events.filter((event) => event.type === 'card_reviewed');
      expect(reviewed).toHaveLength(1);
      expect(reviewed[0]?.payload).toMatchObject({ rating: 'good', confidence: null });
      // Calificar al instante no da XP, para que no se pueda ganar tocando sin leer
      expect(events.some((event) => event.type === 'xp_awarded')).toBe(false);
    });
  });

  it('una tarjeta fallada no pregunta la causa, vuelve al final y no registra ninguna', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, { seed: seedDeck(false) });
    await typing.click(
      await screen.findByRole('button', { name: t.reviewSetup.start(1) }, { timeout: 10_000 }),
    );
    await typing.click(await screen.findByRole('button', { name: t.review.show }));
    await pastTapGuard();
    await typing.click(
      screen.getByRole('button', { name: new RegExp(`^${t.review.ratings.again}`) }),
    );
    // Las causas del fallo son las del ENARM. En pregrado la tarjeta vuelve a salir sin ese paso, y era la última
    expect(await screen.findByRole('button', { name: t.review.show })).toBeVisible();
    expect(screen.getByText('¿Cuál es el tratamiento de primera línea?')).toBeVisible();
    expect(screen.queryByText(t.review.causeQuestion)).toBeNull();
    for (const name of Object.values(t.review.causes)) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByText(t.review.doneTitle)).toBeNull();
    const { api, user } = app;
    await waitFor(async () => {
      const events = await api.repos.events.query({ userId: user.id });
      expect(events.find((event) => event.type === 'card_reviewed')?.payload).toMatchObject({
        rating: 'again',
      });
      expect(events.some((event) => event.type === 'cause_reported')).toBe(false);
    });
    // La segunda vez se recuerda y la sesión termina, sin hablar de XP
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    await pastTapGuard();
    await typing.click(
      screen.getByRole('button', { name: new RegExp(`^${t.review.ratings.good}`) }),
    );
    expect(await screen.findByText(t.review.doneTitle)).toBeVisible();
    expect(screen.getByText(t.b7.focusMode.reviewDone(2))).toBeVisible();
    expect(screen.queryByText(/XP/)).toBeNull();
  });

  it('con la seguridad encendida la pregunta antes de revelar y la registra', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: seedDeck(false),
      user: { settings: UserSettingsSchema.parse({ cardConfidenceStep: true }) },
    });
    await typing.click(
      await screen.findByRole('button', { name: t.reviewSetup.start(1) }, { timeout: 10_000 }),
    );
    const sure = await screen.findByRole('button', { name: t.review.confidence.sure });
    await pastTapGuard();
    await typing.click(sure);
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    await pastTapGuard();
    await typing.click(
      screen.getByRole('button', { name: new RegExp(`^${t.review.ratings.good}`) }),
    );
    const { api, user } = app;
    await waitFor(async () => {
      const events = await api.repos.events.query({ userId: user.id });
      expect(events.find((event) => event.type === 'card_reviewed')?.payload).toMatchObject({
        confidence: 'sure',
      });
    });
  });

  it('se puede repasar solo con el teclado, Espacio muestra y los números califican', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, { seed: seedDeck(false) });
    await typing.click(
      await screen.findByRole('button', { name: t.reviewSetup.start(1) }, { timeout: 10_000 }),
    );
    await screen.findByText('¿Cuál es el tratamiento de primera línea?');
    (document.activeElement as HTMLElement | null)?.blur();
    await typing.keyboard(' ');
    expect(await screen.findByText('Amoxicilina')).toBeVisible();
    // 1 es Otra vez. En pregrado no pregunta el motivo y la tarjeta vuelve a salir
    await typing.keyboard('1');
    const { api, user } = app;
    await waitFor(async () => {
      const events = await api.repos.events.query({ userId: user.id });
      expect(events.find((event) => event.type === 'card_reviewed')?.payload).toMatchObject({
        rating: 'again',
      });
    });
    await waitFor(() => {
      expect(screen.queryByText('Amoxicilina')).toBeNull();
    });
    expect(screen.queryByText(t.review.causeQuestion)).toBeNull();
    // Espacio la muestra de nuevo y 3 es Bien
    await typing.keyboard(' ');
    expect(await screen.findByText('Amoxicilina')).toBeVisible();
    await typing.keyboard('3');
    expect(await screen.findByText(t.review.doneTitle)).toBeVisible();
    const events = await api.repos.events.query({ userId: user.id });
    expect(events.some((event) => event.type === 'cause_reported')).toBe(false);
  });

  it('ninguna tarjeta lleva etiqueta de demostración por sí sola, queda el aviso global (4.1 del plan)', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, { seed: seedDeck(true) });
    const start = await screen.findByRole(
      'button',
      { name: t.reviewSetup.start(1) },
      { timeout: 10_000 },
    );
    expect(screen.queryByText(/no validad[oa]s? por médicos/)).toBeNull();
    await typing.click(start);
    await screen.findByText('¿Cuál es el tratamiento de primera línea?');
    expect(screen.queryByText(/no validad[oa]s? por médicos/)).toBeNull();
  });

  it.each([
    { first: 0, asked: 'Fármaco de primera línea', shown: 'Amoxicilina' },
    { first: 1, asked: 'Amoxicilina', shown: 'Fármaco de primera línea' },
  ])(
    'una tarjeta inversa pregunta $asked cuando sale primero la carta $first y muestra $shown',
    async ({ first, asked, shown }) => {
      const typing = userEvent.setup();
      const ordinals = first === 0 ? [0, 1] : [1, 0];
      app = await renderApp(SCREENS.review.path, {
        seed: seedNoteDeck(
          {
            kind: 'basic_reverse',
            front: '<p>Fármaco de primera línea</p>',
            back: '<p>Amoxicilina</p>',
          },
          ordinals,
        ),
      });
      // Las dos cartas son hermanas, así que hoy solo sale una
      await typing.click(
        await screen.findByRole('button', { name: t.reviewSetup.start(1) }, { timeout: 10_000 }),
      );
      expect(await screen.findByText(asked)).toBeVisible();
      expect(screen.queryByText(shown)).toBeNull();
      await typing.click(screen.getByRole('button', { name: t.review.show }));
      await pastTapGuard();
      expect(screen.getByText(shown)).toBeVisible();
      // La pregunta sigue a la vista junto a la respuesta
      expect(screen.getByText(asked)).toBeVisible();
      await typing.click(
        screen.getByRole('button', { name: new RegExp(`^${t.review.ratings.good}`) }),
      );
      expect(await screen.findByText(t.review.doneTitle)).toBeVisible();
      const { api, user } = app;
      await waitFor(async () => {
        const events = await api.repos.events.query({ userId: user.id });
        const reviewed = events.filter((event) => event.type === 'card_reviewed');
        expect(reviewed).toHaveLength(1);
        const card = (await api.repos.cards.list()).find(
          (entry) => entry.id === reviewed[0]?.payload.cardId,
        );
        expect(card?.ordinal).toBe(first);
      });
    },
  );

  it.each([
    { ordinal: 1, front: '[…]', marked: 'El ventrículo izquierdo bombea a la aorta' },
    { ordinal: 2, front: 'El […] bombea a la aorta', marked: 'ventrículo izquierdo' },
  ])(
    'un cloze anidado en la carta c$ordinal oculta lo que toca y lo revela al mostrar',
    async ({ ordinal, front, marked }) => {
      const typing = userEvent.setup();
      app = await renderApp(SCREENS.review.path, {
        seed: seedNoteDeck(
          {
            kind: 'cloze',
            text: '<p>{{c1::El {{c2::ventrículo izquierdo}} bombea a la aorta}}</p>',
            extra: '',
          },
          ordinal === 1 ? [1, 2] : [2, 1],
        ),
      });
      await typing.click(
        await screen.findByRole('button', { name: t.reviewSetup.start(1) }, { timeout: 10_000 }),
      );
      await screen.findByText('[…]');
      const faces = () =>
        [...document.querySelectorAll('.card-html')].map((face) => face.textContent);
      // En la pregunta no queda nada de lo que se oculta, ni lo del hueco de adentro
      expect(faces()).toEqual([front]);
      await typing.click(screen.getByRole('button', { name: t.review.show }));
      expect(faces()).toEqual([front, 'El ventrículo izquierdo bombea a la aorta']);
      // Se resalta solo el hueco que se preguntó
      expect(screen.getByText(marked, { selector: 'mark' })).toBeVisible();
    },
  );

  // Modo enfoque (respuesta 82 del plan del cambio, B7)
  it('en modo enfoque el fin del repaso no dice el XP', async () => {
    usePreferences.setState({ appearance: { ...DEFAULT_APPEARANCE, focusMode: true } });
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, { seed: seedDeck(false) });
    await typing.click(
      await screen.findByRole('button', { name: t.reviewSetup.start(1) }, { timeout: 10_000 }),
    );
    await typing.click(await screen.findByRole('button', { name: t.review.show }));
    await pastTapGuard();
    await typing.click(
      screen.getByRole('button', { name: new RegExp(`^${t.review.ratings.good}`) }),
    );
    expect(await screen.findByText(t.review.doneTitle)).toBeVisible();
    expect(screen.getByText(t.b7.focusMode.reviewDone(1))).toBeVisible();
    expect(screen.queryByText(t.review.doneBody(1, 0))).toBeNull();
    expect(screen.queryByText(/XP/)).toBeNull();
  });
});
