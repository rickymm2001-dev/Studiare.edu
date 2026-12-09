// @vitest-environment jsdom
// Prueba del ENARM apartada de src/app/App.test.tsx (D-152). Las misiones de hoy no están en pregrado
import 'fake-indexeddb/auto';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createEvent } from '@/data/events/createEvent';
import { newId } from '@/data/testing/fixtures';
import { t } from '@/i18n/es-MX';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  if (app) await resetApp(app.api);
  app = undefined;
});

describe('Inicio del ENARM', () => {
  it('con más de 100 repasos, que antes ganaban una insignia, Inicio no avisa ni guarda insignias vistas', async () => {
    app = await renderApp(SCREENS.home.path, {
      seed: async (api, user) => {
        const now = Date.now();
        for (let index = 0; index < 120; index += 1) {
          const stamp = new Date(now - (120 - index) * 1000);
          await api.repos.events.append(
            createEvent(
              'card_reviewed',
              {
                cardId: newId(),
                deckId: newId(),
                source: 'card',
                rating: 'good',
                confidence: null,
                msToReveal: 2000,
                msToRate: 1500,
                stateBefore: null,
                stateAfter: {
                  due: stamp.toISOString(),
                  stability: 1,
                  difficulty: 5,
                  scheduledDays: 1,
                  learningSteps: 0,
                  reps: 1,
                  lapses: 0,
                  state: 'review',
                  lastReview: stamp.toISOString(),
                },
              },
              { userId: user.id, tz: user.timeZone, clock: { now: () => stamp } },
            ),
          );
        }
      },
    });
    // Las misiones de hoy siguen en Inicio y la de tarjetas ya se cumplió
    const missions = await screen.findByRole(
      'list',
      { name: t.widgets.names.missions },
      { timeout: 15_000 },
    );
    expect(await within(missions).findByText(t.missions.done)).toBeVisible();
    expect(screen.queryByText(/insignia/i)).toBeNull();
    expect(screen.queryByRole('link', { name: /logros/i })).toBeNull();
    expect(Object.keys(localStorage).filter((key) => key.includes('badges'))).toEqual([]);
  }, 30_000);
});
