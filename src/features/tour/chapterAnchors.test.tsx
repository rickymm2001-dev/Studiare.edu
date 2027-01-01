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
import { writeStoredFlags } from '@/config/featureFlags';
import type * as CloudClient from '@/data/cloud/client';
import { loadCloud } from '@/data/cloud/client';
import type { DataApi } from '@/data/context';
import type { User } from '@/data/schemas/people';
import { createManualDeck, saveManualNote } from '@/data/usecases/manualDecks';
import { createOutline } from '@/data/usecases/outlines';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { CHAPTER_IDS, CHAPTER_STEPS, chapterPath, type ChapterId } from './chapters';

vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));
vi.mock('@/data/cloud/client', async (original) => {
  const actual = await original<typeof CloudClient>();
  return { ...actual, loadCloud: vi.fn(actual.loadCloud) };
});
vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 20_000 };

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

const anchorsOf = (chapter: ChapterId, screenKey: string) =>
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

  it('sin la lista de cursos, Mis cursos conserva la entrada del menú para señalar', async () => {
    const step = CHAPTER_STEPS.basics.find(({ key }) => key === 'myCourses');
    app = await renderApp(contentLaneText.paths.myCourses);
    await expectAnchors([step?.fallback ?? '']);
    expect(document.querySelector(step?.anchor ?? '')).toBeNull();
  });

  // En producción studentDates está encendida. Con las funciones nuevas en la base y sin ellas
  it.each([
    ['con las funciones nuevas', true, 'viewsWeek'],
    ['sin las funciones nuevas', false, 'views'],
  ])('el Calendario con fechas %s tiene sus anclas', async (_name, details, viewsKey) => {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        !details && name.includes('calendar_date')
          ? { data: null, error: { code: 'PGRST202', message: 'no existe' }, status: 404 }
          : { data: name.endsWith('consent') ? null : [], error: null },
      ),
    );
    vi.mocked(loadCloud).mockResolvedValue({
      rpc,
      from: () => ({
        select: () => ({
          eq: () => Promise.resolve({ data: [], error: null }),
          then: (done: (value: unknown) => unknown) => done({ data: [], error: null }),
        }),
      }),
    } as never);
    app = await renderApp(SCREENS.calendar.path, {
      seed: () => {
        writeStoredFlags({ studentDates: true });
        return Promise.resolve();
      },
    });
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith(details ? 'my_calendar_dates' : 'my_student_dates');
    }, WAIT);
    await expectAnchors(
      CHAPTER_STEPS.calendar.flatMap((step) =>
        step.anchor && (step.key === viewsKey || step.key === 'month' || step.key === 'export')
          ? [step.anchor]
          : [],
      ),
    );
    vi.mocked(loadCloud).mockReset();
  });

  // Los demás pasos, cada uno en la ruta a la que navega. Las carpetas, Repasar y Mis cursos ya se miran arriba
  const covered = ['folders', 'myCourses'];
  const steps = CHAPTER_IDS.flatMap((id) => CHAPTER_STEPS[id]).filter(
    (step) => step.anchor && !covered.includes(step.key) && step.screen !== 'review',
  );

  it.each([...new Set(steps.map((step) => chapterPath(step) ?? ''))])(
    'las anclas de %s existen',
    async (path) => {
      app = await renderApp(path);
      await expectAnchors(
        steps.flatMap((step) => (chapterPath(step) === path ? [step.anchor ?? ''] : [])),
      );
    },
  );
});
