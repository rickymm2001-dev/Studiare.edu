// @vitest-environment jsdom
// Apuntes en pregrado sin curso activo. Igual que Mazos, quedan en consulta. Se ve la lista, se busca y se abre cada
// apunte para leerlo, con su esquema. Escribir, crear un apunte, cambiar su mazo y tema, sacar tarjetas de sus líneas,
// las tarjetas con IA, el repaso relámpago, el modo clase y borrar esperan a un curso activo
import 'fake-indexeddb/auto';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { newId } from '@/data/ids';
import { fakeRpc } from '@/data/testing/bankCloud';
import { subscribe } from '@/data/testing/fixtures';
import { createOutline, saveOutline } from '@/data/usecases/outlines';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { outlinesGuideText } from '@/i18n/lanes/outlinesGuide';
import { outlinesViewText } from '@/i18n/lanes/outlinesView';

vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));
vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

// ProseMirror mide rectángulos que jsdom no calcula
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
  holder.cloud = null;
  localStorage.clear();
  useCloud.setState({ state: { status: 'off' } });
});

const readOnly = contentLaneText.toolsLock.readOnly.apuntes;
const SECTION = 'Tratamiento';
const LINE = 'La metformina es el tratamiento de primera línea >> diabetes tipo 2';

interface Line {
  id: string;
  text: string;
  children: Line[];
}
const node = (text: string, ...children: Line[]): Line => ({ id: newId(), text, children });

/** La cuenta conectada y sin ningún acceso vigente, con los planes a la venta */
function withoutActiveCourse() {
  holder.cloud = fakeRpc({ my_access: () => [] });
  writeStoredFlags({ coursePlans: true });
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId: 'cuenta', email: 'ana@ejemplo.mx', role: 'student', alias: 'Ana' },
    },
  });
}

describe.runIf(isPregradoBuild())('Apuntes en pregrado sin curso activo', () => {
  it('se leen y se buscan, sin escribir, crear, sacar tarjetas, IA ni borrar', async () => {
    const user = userEvent.setup();
    withoutActiveCourse();
    app = await renderApp(SCREENS.outlines.path, {
      seed: async (api, student) => {
        await subscribe(api, student);
        const outline = await createOutline(api, student, { title: 'Diabetes' });
        await saveOutline(api, student, {
          outlineId: outline.id,
          nodes: [node(SECTION, node(LINE))],
        });
      },
    });
    // El aviso de consulta, con la salida al catálogo
    const notice = within(await screen.findByRole('region', { name: readOnly.title }, WAIT));
    expect(notice.getByText(readOnly.body)).toBeVisible();
    expect(notice.getByRole('link', { name: contentLaneText.toolsLock.goToStore })).toHaveAttribute(
      'href',
      '/cursos',
    );
    // Ni el candado que cerraba la pantalla entera ni el formulario de un apunte nuevo
    expect(
      screen.queryByRole('region', { name: contentLaneText.toolsLock.apuntes.title }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: t.outlines.create })).toBeNull();
    expect(screen.queryByRole('button', { name: outlinesViewText.newOutline })).toBeNull();
    expect(screen.queryByRole('button', { name: outlinesViewText.folders.today })).toBeNull();

    // La búsqueda sigue
    await screen.findByRole('link', { name: t.outlines.open('Diabetes') }, WAIT);
    await user.type(screen.getByLabelText(t.outlines.search), 'metformina');
    expect(await screen.findByText(t.outlines.searchResults(1), undefined, WAIT)).toBeVisible();
    await user.clear(screen.getByLabelText(t.outlines.search));

    // Al abrirlo desde su hoja se lee completo
    const sheets = within(
      await screen.findByRole('region', { name: outlinesViewText.sheetsLabel }, WAIT),
    );
    await user.click(sheets.getByRole('link', { name: t.outlines.open('Diabetes') }));
    const view = await screen.findByRole('textbox', { name: t.outlines.editor.label }, WAIT);
    await waitFor(() => {
      expect(view).toHaveTextContent(LINE);
    }, WAIT);
    expect(view).toHaveAttribute('contenteditable', 'false');
    // El esquema para saltar a una sección sigue, plegado como siempre
    expect(
      screen.getByRole('navigation', { name: t.outlines.structure.label, hidden: true }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(t.outlines.editor.titleLabel)).toHaveAttribute('readonly');
    expect(screen.getByRole('region', { name: readOnly.title })).toBeVisible();
    // Sin barra, sin mazo y tema, sin tarjetas que saldrían del apunte, sin IA, sin repaso relámpago ni modo clase
    expect(screen.queryByRole('toolbar', { name: t.outlines.editor.toolbar })).toBeNull();
    expect(screen.queryByRole('heading', { name: t.outlines.settings.title })).toBeNull();
    expect(screen.queryByRole('region', { name: t.outlines.preview.title })).toBeNull();
    expect(screen.queryByRole('region', { name: t.outlines.ai.title })).toBeNull();
    expect(screen.queryByRole('button', { name: t.recallSprint.open })).toBeNull();
    expect(screen.queryByRole('button', { name: t.outlines.editor.classMode })).toBeNull();
    expect(screen.queryByRole('button', { name: t.outlines.remove.button })).toBeNull();
    expect(screen.queryByRole('button', { name: outlinesViewText.page.more })).toBeNull();
    expect(screen.queryByRole('button', { name: outlinesViewText.page.practice })).toBeNull();
    expect(screen.queryByText(t.outlines.cheatsheet.title)).toBeNull();
  });

  it('sin apuntes la lista vacía no invita a crear uno', async () => {
    withoutActiveCourse();
    app = await renderApp(SCREENS.outlines.path);
    expect(await screen.findByText(readOnly.empty, undefined, WAIT)).toBeVisible();
    expect(screen.queryByText(t.outlines.empty)).toBeNull();
    expect(screen.queryByRole('button', { name: t.outlines.create })).toBeNull();
    expect(screen.queryByRole('button', { name: outlinesViewText.newOutline })).toBeNull();
    expect(screen.queryByRole('button', { name: outlinesViewText.folders.today })).toBeNull();
  });

  it('la guía se abre igual y vuelve a los apuntes', async () => {
    withoutActiveCourse();
    app = await renderApp(`${SCREENS.outlines.path}?guia`);
    expect(
      await screen.findByRole('heading', { level: 1, name: outlinesGuideText.title }, WAIT),
    ).toBeVisible();
    expect(
      await screen.findByRole('region', { name: outlinesGuideText.practice.title }, WAIT),
    ).toBeVisible();
    expect(screen.queryByRole('region', { name: readOnly.title })).toBeNull();
    expect(screen.getByRole('link', { name: outlinesGuideText.back })).toHaveAttribute(
      'href',
      SCREENS.outlines.path,
    );
  });

  it('con el modo clase en la dirección tampoco deja escribir', async () => {
    withoutActiveCourse();
    let id = '';
    app = await renderApp(SCREENS.outlines.path, {
      seed: async (api, student) => {
        const outline = await createOutline(api, student, { title: 'Diabetes' });
        id = outline.id;
      },
    });
    await screen.findByRole('region', { name: readOnly.title }, WAIT);
    const router = app.router;
    await act(async () => {
      await router.navigate(`${SCREENS.outlines.path}?apunte=${id}&modo=clase`);
    });
    const view = await screen.findByRole('textbox', { name: t.outlines.editor.label }, WAIT);
    expect(view).toHaveAttribute('contenteditable', 'false');
    expect(screen.getByRole('region', { name: readOnly.title })).toBeVisible();
    expect(screen.queryByRole('toolbar', { name: t.outlines.editor.toolbar })).toBeNull();
  });
});
