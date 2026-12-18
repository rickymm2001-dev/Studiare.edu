// @vitest-environment jsdom
// Pruebas del ENARM apartadas de src/features/review/ReviewScreen.test.tsx (D-152). El paso que pregunta por qué
// fallaste después de cada Otra vez, con las causas del análisis de sesgos del ENARM, y su atajo de teclado. En
// pregrado ese paso no sale, porque nadie lee esas causas, y lo prueba el archivo de src
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import type { DataApi } from '@/data/context';
import { newId } from '@/data/testing/fixtures';
import type { User } from '@/data/schemas/people';
import { t } from '@/i18n/es-MX';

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

describe('pantalla de Repasar, causa del fallo', () => {
  it('una tarjeta fallada pregunta la causa y la registra', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, { seed: seedDeck(false) });
    await typing.click(
      await screen.findByRole('button', { name: t.reviewSetup.start(1) }, { timeout: 10_000 }),
    );
    await typing.click(await screen.findByRole('button', { name: t.review.show }));
    await typing.click(
      screen.getByRole('button', { name: new RegExp(`^${t.review.ratings.again}`) }),
    );
    // Los siete motivos de Ricardo (4.23 del plan del cambio)
    for (const name of Object.values(t.review.causes)) {
      expect(await screen.findByRole('button', { name })).toBeVisible();
    }
    await typing.click(screen.getByRole('button', { name: t.review.causes.knowledge }));
    const { api, user } = app;
    await waitFor(async () => {
      const events = await api.repos.events.query({ userId: user.id });
      expect(events.find((event) => event.type === 'cause_reported')?.payload).toMatchObject({
        targetKind: 'card',
        cause: 'knowledge',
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
    // 1 es Otra vez. La tarjeta pregunta el motivo y 2 elige Tiempo
    await typing.keyboard('1');
    expect(await screen.findByText(t.review.causeQuestion)).toBeVisible();
    await typing.keyboard('2');
    const { api, user } = app;
    await waitFor(async () => {
      const events = await api.repos.events.query({ userId: user.id });
      expect(events.find((event) => event.type === 'card_reviewed')?.payload).toMatchObject({
        rating: 'again',
      });
      expect(events.find((event) => event.type === 'cause_reported')?.payload).toMatchObject({
        cause: 'time',
      });
    });
  });
});
