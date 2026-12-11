// @vitest-environment jsdom
// Apuntes que vienen de una clase (Clase como centro). La lista los agrupa por curso y deja Sueltos a los demás,
// sin perder la búsqueda. El apunte abierto lleva a la clase y a cada minuto marcado
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { ensureLessonOutline, type LessonContext } from '@/data/usecases/lessonStudy';
import { createOutline } from '@/data/usecases/outlines';
import { t } from '@/i18n/es-MX';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';

vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => null,
  cloudConfigured: () => false,
  loadCloud: () => Promise.resolve(null),
}));
vi.setConfig({ testTimeout: 30_000 });

beforeAll(() => {
  const rect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) };
  Range.prototype.getBoundingClientRect = () => rect;
  Range.prototype.getClientRects = () => ({
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  });
  document.elementFromPoint = () => null;
});

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

const text = lessonStudyLaneText.outlines;
const L1 = '01JF0000000000000000000001';
const L2 = '01JF0000000000000000000002';
const WAIT = { timeout: 20_000 };
const lesson = (n: number, course: 'a' | 'b'): LessonContext => ({
  lessonId: `3f2b8c1e-5a4d-4e7f-9b1a-2c3d4e5f6a7${n}`,
  blockId: course === 'a' ? '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d' : '8a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0e',
  courseTitle: course === 'a' ? 'Anatomía 1' : 'Fisiología 1',
  lessonTitle: `Clase ${n}`,
  subjectName: course === 'a' ? 'Anatomía' : 'Fisiología',
});

describe('Apuntes de una clase', () => {
  it('la lista agrupa por curso, deja Sueltos a los demás y conserva la búsqueda', async () => {
    const user = userEvent.setup();
    app = await renderApp('/apuntes', {
      seed: async (api, student) => {
        await ensureLessonOutline(api, student, lesson(1, 'a'));
        await ensureLessonOutline(api, student, lesson(2, 'a'));
        await ensureLessonOutline(api, student, lesson(3, 'b'));
        await createOutline(api, student, { title: 'Mi apunte libre' });
      },
    });
    const anatomy = await screen.findByRole('region', { name: text.courseGroupLabel('Anatomía 1') }, WAIT);
    expect(within(anatomy).getByRole('heading', { name: 'Anatomía 1' })).toBeVisible();
    expect(within(anatomy).getAllByRole('link')).toHaveLength(2);
    const physiology = screen.getByRole('region', { name: text.courseGroupLabel('Fisiología 1') });
    expect(within(physiology).getAllByRole('link')).toHaveLength(1);
    const loose = screen.getByRole('region', { name: text.looseTitle });
    expect(within(loose).getByText('Mi apunte libre')).toBeVisible();
    expect(within(loose).queryByText('Clase 1')).toBeNull();

    await user.type(screen.getByLabelText(t.outlines.search), 'libre');
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: text.courseGroupLabel('Anatomía 1') })).toBeNull();
    });
    expect(screen.getByText('Mi apunte libre')).toBeVisible();
  });

  it('el apunte abierto lleva a la clase y a cada minuto, en orden', async () => {
    const ctx = lesson(1, 'a');
    let outlineId = '';
    app = await renderApp('/apuntes', {
      seed: async (api, student) => {
        const outline = await ensureLessonOutline(api, student, ctx);
        outlineId = outline.id;
        await api.repos.outlines.put({
          ...outline,
          nodes: [
            { id: L1, text: 'Raíces del plexo', children: [] },
            { id: L2, text: 'Nervio axilar', children: [] },
          ],
          moments: { [L1]: { part: 2, seconds: 90 }, [L2]: { part: 1, seconds: 754 } },
        });
      },
    });
    // La siembra puede seguir corriendo cuando renderApp responde
    await waitFor(() => {
      expect(outlineId).not.toBe('');
    });
    await app.router.navigate(`/apuntes?apunte=${outlineId}`);
    const goto = await screen.findByRole('link', { name: text.goToLessonFor('Clase 1') }, WAIT);
    expect(goto).toHaveAttribute('href', `/clase/${ctx.lessonId}`);
    const first = await screen.findByRole('link', { name: /Ir al minuto Parte 1 · 12:34/ }, WAIT);
    expect(first).toHaveAttribute('href', `/clase/${ctx.lessonId}?t=754`);
    const second = screen.getByRole('link', { name: /Ir al minuto Parte 2 · 1:30/ });
    expect(second).toHaveAttribute('href', `/clase/${ctx.lessonId}?t=90&parte=2`);
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('un apunte suelto no muestra enlace a la clase', async () => {
    let outlineId = '';
    app = await renderApp('/apuntes', {
      seed: async (api, student) => {
        outlineId = (await createOutline(api, student, { title: 'Suelto' })).id;
      },
    });
    // La siembra puede seguir corriendo cuando renderApp responde
    await waitFor(() => {
      expect(outlineId).not.toBe('');
    });
    await app.router.navigate(`/apuntes?apunte=${outlineId}`);
    await screen.findByRole('textbox', { name: /Título/i }, WAIT);
    expect(screen.queryByRole('link', { name: text.goToLesson })).toBeNull();
  });
});
