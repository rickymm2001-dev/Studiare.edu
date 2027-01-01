// @vitest-environment jsdom
// Cada ancla de los capítulos tiene que existir en la pantalla real. Si una pantalla cambia su nombre o su estructura,
// el paso se iría al centro sin que nada más lo avise
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import type { DataApi } from '@/data/context';
import type { User } from '@/data/schemas/people';
import { createManualDeck, saveManualNote } from '@/data/usecases/manualDecks';
import { createOutline } from '@/data/usecases/outlines';
import { t } from '@/i18n/es-MX';
import { CHAPTER_STEPS, type PracticeChapterId } from './chapters';

vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));
vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 20_000 };

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

const anchorsOf = (chapter: PracticeChapterId, screenKey: string) =>
  CHAPTER_STEPS[chapter].flatMap((step) =>
    step.screen === screenKey && step.anchor ? [step.anchor] : [],
  );

async function expectAnchors(anchors: string[]) {
  expect(anchors.length).toBeGreaterThan(0);
  await waitFor(() => {
    for (const anchor of anchors) expect(document.querySelector(anchor), anchor).not.toBeNull();
  }, WAIT);
}

async function ownCard(api: DataApi, user: User): Promise<void> {
  const deck = await createManualDeck(api, user, { name: 'Histología' });
  await saveManualNote(api, user, {
    deckId: deck.id,
    draft: { kind: 'basic', front: 'Frente', back: 'Reverso' },
  });
}

describe.runIf(isPregradoBuild())('las anclas de los capítulos', () => {
  it('Repasar las tiene con tarjetas pendientes y sin ellas', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, { seed: ownCard });
    await screen.findByText(t.reviewSetup.title, undefined, WAIT);
    await expectAnchors(anchorsOf('review', 'review'));

    // Sin ningún mazo marcado no toca nada y el resumen cambia de forma
    await typing.click(screen.getByText(t.reviewSetup.filters));
    await typing.click(screen.getByLabelText('Histología'));
    await waitFor(() => {
      expect(document.querySelector('#resumen-repaso')).not.toBeNull();
    }, WAIT);
    await expectAnchors(anchorsOf('review', 'review'));
  });

  it('Apuntes tiene sus carpetas', async () => {
    app = await renderApp(SCREENS.outlines.path, {
      seed: async (api, user) => {
        await createOutline(api, user, { title: 'Mi apunte' });
      },
    });
    await expectAnchors(anchorsOf('lesson', 'outlines'));
  });
});
