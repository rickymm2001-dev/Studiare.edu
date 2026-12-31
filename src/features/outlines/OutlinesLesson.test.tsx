// @vitest-environment jsdom
// Apuntes que vienen de una clase (Clase como centro). La lista los pone en la carpeta de su materia y deja Sueltos a
// los demás, sin perder la búsqueda. El apunte abierto lleva a la clase y a cada minuto marcado
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { ensureLessonOutline, type LessonContext } from '@/data/usecases/lessonStudy';
import { createOutline } from '@/data/usecases/outlines';
import { t } from '@/i18n/es-MX';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import { outlinesViewText } from '@/i18n/lanes/outlinesView';

vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => null,
  cloudConfigured: () => false,
  loadCloud: () => Promise.resolve(null),
}));
vi.setConfig({ testTimeout: 30_000 });

beforeAll(() => {
  const rect = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    toJSON: () => ({}),
  };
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
  blockId:
    course === 'a'
      ? '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d'
      : '8a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0e',
  courseTitle: course === 'a' ? 'Anatomía 1' : 'Fisiología 1',
  lessonTitle: `Clase ${n}`,
  subjectName: course === 'a' ? 'Anatomía' : 'Fisiología',
});

describe('Apuntes de una clase', () => {
  it('la lista los pone en la carpeta de su materia, deja Sueltos a los demás y conserva la búsqueda', async () => {
    const user = userEvent.setup();
    app = await renderApp('/apuntes', {
      seed: async (api, student) => {
        await ensureLessonOutline(api, student, lesson(1, 'a'));
        await ensureLessonOutline(api, student, lesson(2, 'a'));
        await ensureLessonOutline(api, student, lesson(3, 'b'));
        await createOutline(api, student, { title: 'Mi apunte libre' });
      },
    });
    const folders = within(
      await screen.findByRole('navigation', { name: outlinesViewText.folders.label }, WAIT),
    );
    const sheets = () =>
      within(screen.getByRole('region', { name: outlinesViewText.sheetsLabel })).getAllByRole(
        'link',
      );
    await waitFor(() => {
      expect(sheets()).toHaveLength(4);
    }, WAIT);
    await user.click(folders.getByRole('link', { name: 'Anatomía 2' }));
    expect(sheets()).toHaveLength(2);
    await user.click(folders.getByRole('link', { name: `${text.looseTitle} 1` }));
    expect(sheets().map((link) => link.getAttribute('aria-label'))).toEqual([
      t.outlines.open('Mi apunte libre'),
    ]);

    // Como lista salen los mismos, y la búsqueda recorre todas las carpetas
    await user.click(screen.getByRole('button', { name: outlinesViewText.views.list }));
    expect(sheets()).toHaveLength(1);
    await user.type(screen.getByLabelText(t.outlines.search), 'clase');
    expect(await screen.findByText(t.outlines.searchResults(3))).toBeVisible();
    expect(screen.queryByText('Mi apunte libre')).toBeNull();
  });

  it('Apunte nuevo se crea en un cajón, en la carpeta de su materia', async () => {
    const user = userEvent.setup();
    app = await renderApp('/apuntes');
    await user.click(
      await screen.findByRole('button', { name: outlinesViewText.newOutline }, WAIT),
    );
    const drawer = within(await screen.findByRole('dialog', { name: outlinesViewText.newOutline }));
    // Sin materia ni título avisa y no crea nada
    await user.click(drawer.getByRole('button', { name: t.outlines.create }));
    expect(drawer.getByText(outlinesViewText.drawer.nothingWritten)).toBeVisible();
    await user.type(drawer.getByLabelText(t.outlines.subject.freeName), 'Historia');
    await user.type(drawer.getByLabelText(t.outlines.editor.titleLabel), 'Roma');
    await user.click(drawer.getByRole('button', { name: t.outlines.create }));
    const trail = within(
      await screen.findByRole('navigation', { name: outlinesViewText.page.trail }, WAIT),
    );
    expect(screen.getByLabelText(t.outlines.editor.titleLabel)).toHaveValue('Roma');
    expect(trail.getByRole('link', { name: 'Historia' })).toHaveAttribute(
      'href',
      '/apuntes?carpeta=historia',
    );
  });

  it('el apunte de hoy se crea una sola vez', async () => {
    const user = userEvent.setup();
    app = await renderApp('/apuntes', {
      seed: async (api, student) => {
        await createOutline(api, student, { title: 'Otro' });
      },
    });
    const today = { name: outlinesViewText.folders.today };
    for (let round = 0; round < 2; round += 1) {
      await user.click(await screen.findByRole('button', today, WAIT));
      await screen.findByLabelText(t.outlines.editor.titleLabel, undefined, WAIT);
      await app.router.navigate('/apuntes');
    }
    await screen.findByRole('button', today, WAIT);
    expect(await app.api.repos.outlines.list()).toHaveLength(2);
  });

  it('desde el menú del apunte se borra, con su confirmación', async () => {
    const user = userEvent.setup();
    app = await renderApp('/apuntes', {
      seed: async (api, student) => {
        await createOutline(api, student, { title: 'Para borrar' });
      },
    });
    await user.click(
      await screen.findByRole('link', { name: t.outlines.open('Para borrar') }, WAIT),
    );
    await user.click(await screen.findByRole('button', { name: outlinesViewText.page.more }, WAIT));
    await user.click(await screen.findByRole('menuitem', { name: t.outlines.remove.button }));
    const dialog = within(await screen.findByRole('alertdialog'));
    await user.click(dialog.getByRole('button', { name: t.outlines.remove.confirm }));
    expect(await screen.findByText(t.outlines.empty, undefined, WAIT)).toBeVisible();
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
    // Junto a cada línea va su minuto, y la lista ordenada queda plegada a un lado
    await waitFor(() => {
      const beside = [...document.querySelectorAll('[data-line-aside] a')];
      expect(beside.map((link) => link.getAttribute('href'))).toEqual([
        `/clase/${ctx.lessonId}?t=90&parte=2`,
        `/clase/${ctx.lessonId}?t=754`,
      ]);
    }, WAIT);
    const summary = screen.getByText(text.momentsTitle);
    const list = summary.closest('details');
    if (!list) throw new Error('Falta la lista de minutos');
    expect(list).not.toHaveAttribute('open');
    await userEvent.setup().click(summary);
    const first = within(list).getByRole('link', { name: /Ir al minuto Parte 1 · 12:34/ });
    expect(first).toHaveAttribute('href', `/clase/${ctx.lessonId}?t=754`);
    const second = within(list).getByRole('link', { name: /Ir al minuto Parte 2 · 1:30/ });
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
