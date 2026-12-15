// @vitest-environment jsdom
// Repasar en pregrado no enseña las ramas ni las subespecialidades del ENARM. Se elige solo por mazo, la sugerencia de
// los ajustes no habla de preguntas y una selección guardada con menos temas no esconde tarjetas sin decirlo
import 'fake-indexeddb/auto';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import type { DataApi } from '@/data/context';
import { UserSettingsSchema, type User } from '@/data/schemas/people';
import { createManualDeck, saveManualNote } from '@/data/usecases/manualDecks';
import { deckIds } from '@/demo/content/deckEntities';
import { TOPIC_NAMES } from '@/features/shared/topics';
import { t } from '@/i18n/es-MX';

vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));
vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 20_000 };
const PRELOADED = 'paco-prueba';

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

async function ownCard(api: DataApi, user: User): Promise<void> {
  const deck = await createManualDeck(api, user, { name: 'Histología' });
  await saveManualNote(api, user, {
    deckId: deck.id,
    draft: { kind: 'basic', front: 'Frente', back: 'Reverso' },
  });
}

describe('Repasar en pregrado', () => {
  it('elige por mazo, sin ramas, subespecialidades ni preguntas al día', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, { seed: ownCard });
    await screen.findByText(t.reviewSetup.title, undefined, WAIT);
    await typing.click(screen.getByText(t.reviewSetup.filters));
    expect(screen.getByLabelText('Histología')).toBeChecked();
    expect(screen.queryByText(t.reviewSetup.untagged)).toBeNull();
    for (const name of TOPIC_NAMES.values()) expect(screen.queryByText(name)).toBeNull();

    expect(await screen.findByText(t.widgets.plan.title, undefined, WAIT)).toBeVisible();
    expect(screen.queryByText(t.widgets.plan.rows.questions)).toBeNull();
  });

  it('una cuenta que seguía un mazo del ENARM no lo ve ni lo repasa', async () => {
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await ownCard(api, user);
        await api.repos.decks.put({
          id: deckIds.deck(PRELOADED),
          name: 'Mazo precargado',
          description: '',
          ownerId: null,
          origin: 'preloaded',
          visibility: 'public',
          isDemo: true,
          createdAt: '2026-10-01T15:00:00.000Z',
        });
      },
      user: { settings: UserSettingsSchema.parse({ followedDecks: [PRELOADED] }) },
    });
    await screen.findByText(t.reviewSetup.title, undefined, WAIT);
    expect(screen.getByLabelText('Histología')).toBeInTheDocument();
    expect(screen.queryByLabelText('Mazo precargado')).toBeNull();
  });
});
