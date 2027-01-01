// @vitest-environment jsdom
// Repasar una sola clase de un curso desde Repasar y Mazos. La pantalla y la sesión le preguntan a la misma regla, inSelection
// de reviewContent, que acepta cualquier mazo de la cadena de la tarjeta y no solo el de primer nivel
import 'fake-indexeddb/auto';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { subscribe } from '@/data/testing/fixtures';
import { saveLessonCard, type LessonContext } from '@/data/usecases/lessonStudy';
import { t } from '@/i18n/es-MX';
import { studyHubText as text } from '@/i18n/lanes/studyHub';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };

const lesson = (lessonId: string, lessonTitle: string): LessonContext => ({
  lessonId,
  blockId: '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
  courseTitle: 'Anatomía 1',
  lessonTitle,
  subjectName: 'Anatomía',
});

let app: RenderedApp | undefined;
beforeEach(() => {
  writeStoredFlags({ studyHub: true });
});
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  localStorage.clear();
});

describe.runIf(isPregradoBuild())('Repasar una sola clase', () => {
  it('la sesión abre nada más las tarjetas de esa clase, las que dice su renglón', async () => {
    const user = userEvent.setup();
    app = await renderApp('/repasar', {
      seed: async (api, student) => {
        await subscribe(api, student);
        const plexus = lesson('3f2b8c1e-5a4d-4e7f-9b1a-2c3d4e5f6a7b', 'Plexo braquial');
        const shoulder = lesson('4f2b8c1e-5a4d-4e7f-9b1a-2c3d4e5f6a7c', 'Hombro');
        for (const [ctx, front] of [
          [plexus, 'Deltoides'],
          [plexus, 'Bíceps'],
          [shoulder, 'Manguito'],
        ] as const)
          await saveLessonCard(api, student, ctx, { kind: 'basic', front, back: 'Nervio' }, null);
      },
    });
    const list = within(await screen.findByRole('region', { name: text.decks.title }, WAIT));
    // Cada curso se repasa solo, así que Mis cursos ya no va encima y las clases quedan a la vista
    expect(list.getByRole('button', { name: /^Anatomía 1/ })).toHaveTextContent(text.decks.due(3));
    expect(list.getByRole('button', { name: /^Plexo braquial/ })).toHaveTextContent(
      text.decks.due(2),
    );
    // El acceso a las herramientas se sabe un instante después
    await user.click(
      await list.findByRole('button', { name: text.decks.reviewOf('Plexo braquial') }, WAIT),
    );
    expect(await screen.findByText(t.review.progress(1, 2), undefined, WAIT)).toBeVisible();
    expect(screen.queryByText('Manguito')).toBeNull();
  });
});
