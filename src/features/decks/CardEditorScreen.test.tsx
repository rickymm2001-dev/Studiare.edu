// @vitest-environment jsdom
// Tarjeta nueva y editar tarjeta en su propia pantalla. Crear sin mazos, seguir escribiendo, convertir en hueco, ver cómo
// quedará, editar y borrar desde la lista, y no perder lo escrito al salir
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import type { DataApi } from '@/data/context';
import { isLive } from '@/data/schemas/decks';
import type { User } from '@/data/schemas/people';
import { seedManualCards } from '@/data/testing/seedCards';
import { createManualDeck, saveManualNote } from '@/data/usecases/manualDecks';
import type { ToolsAccess } from '@/features/shared/useToolsAccess';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { reviewStudyText } from '@/i18n/reviewStudy';

const OPEN: ToolsAccess = { open: true, failed: false, retry: () => undefined };
const access = vi.hoisted((): { current: ToolsAccess | null } => ({ current: null }));
vi.mock('@/features/shared/useToolsAccess', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToolsAccess: (): ToolsAccess => access.current ?? OPEN,
}));

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 20_000 };
const text = reviewStudyText.editor;
const path = shellNavText.paths.cardEditor;

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  access.current = null;
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

/** Un teléfono no tiene puntero fino, una computadora sí */
function pointer(fine: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: fine)' && fine,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

/** Dos mazos propios, y el primero con una tarjeta */
async function twoDecks(api: DataApi, user: User) {
  const first = await createManualDeck(api, user, { name: 'Fisiología' });
  await createManualDeck(api, user, { name: 'Bioquímica' });
  await saveManualNote(api, user, {
    deckId: first.id,
    draft: { kind: 'basic', front: '¿Qué irriga el nodo sinusal?', back: 'La coronaria derecha' },
  });
}

const field = (name: string) => screen.findByRole('textbox', { name }, WAIT);
const liveNotes = async (api: DataApi) => (await api.repos.notes.list()).filter(isLive);

async function deckId(name: string): Promise<string> {
  const deck = (await app?.api.repos.decks.list())?.find((entry) => entry.name === name);
  if (!deck) throw new Error(`falta el mazo ${name}`);
  return deck.id;
}

describe('tarjeta nueva', () => {
  it('sin ningún mazo crea el primero al guardar y deja lista la siguiente', async () => {
    const typing = userEvent.setup();
    app = await renderApp(path);
    expect(
      await screen.findByRole('heading', { level: 1, name: text.newTitle }, WAIT),
    ).toBeVisible();
    const question = await field(text.question);
    expect(screen.getByRole('button', { name: text.saveAndNew })).toBeDisabled();
    await typing.type(question, 'Primera');
    // Tab pasa a la respuesta
    await typing.tab();
    expect(screen.getByRole('textbox', { name: text.answer })).toHaveFocus();
    await typing.keyboard('Uno');
    await typing.keyboard('{Control>}{Enter}{/Control}');
    expect(await screen.findByText(text.saved(1), undefined, WAIT)).toBeInTheDocument();
    expect(question).toHaveValue('');
    expect(question).toHaveFocus();
    await typing.type(question, 'Segunda');
    await typing.type(screen.getByRole('textbox', { name: text.answer }), 'Dos');
    await typing.click(screen.getByRole('button', { name: text.saveAndNew }));
    const list = screen.getByRole('region', { name: text.list });
    expect(
      await within(list).findByRole('button', { name: t.decks.editor.editNote('Segunda') }),
    ).toBeVisible();
    const { api } = app;
    const own = (await api.repos.decks.list()).filter((deck) => deck.name === text.firstDeck);
    expect(own).toHaveLength(1);
    expect((await liveNotes(api)).map((note) => note.deckId)).toEqual([own[0]?.id, own[0]?.id]);
  });

  it('con una tarjeta a medias el navegador pregunta antes de recargar, y guardada ya no', async () => {
    const typing = userEvent.setup();
    app = await renderApp(path, { seed: twoDecks });
    const asksBeforeUnload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const question = await field(text.question);
    expect(asksBeforeUnload()).toBe(false);
    await typing.type(question, 'A medias');
    expect(asksBeforeUnload()).toBe(true);
    await typing.type(screen.getByRole('textbox', { name: text.answer }), 'Lista');
    await typing.click(screen.getByRole('button', { name: text.saveAndNew }));
    await waitFor(() => {
      expect(question).toHaveValue('');
    }, WAIT);
    expect(asksBeforeUnload()).toBe(false);
  });

  it('sin la respuesta dice qué falta y lleva a ese campo, y Guardar tarjeta regresa a Repasar', async () => {
    const typing = userEvent.setup();
    app = await renderApp(path, { seed: twoDecks });
    await typing.type(await field(text.question), 'Solo la pregunta');
    await typing.click(screen.getByRole('button', { name: text.save }));
    expect(await screen.findByRole('alert')).toBeVisible();
    const answer = screen.getByRole('textbox', { name: text.answer });
    expect(answer).toHaveFocus();
    await typing.type(answer, 'Ahora sí');
    await typing.click(screen.getByRole('button', { name: text.save }));
    await waitFor(() => {
      expect(app?.router.state.location.pathname).toBe(SCREENS.review.path);
    }, WAIT);
    expect(await liveNotes(app.api)).toHaveLength(2);
  });

  it('guardar incompleta desde la vista previa regresa a escribir en el campo que falta', async () => {
    const typing = userEvent.setup();
    app = await renderApp(path, { seed: twoDecks });
    await typing.type(await field(text.question), 'Solo la pregunta');
    await typing.click(screen.getByRole('button', { name: text.preview }));
    expect(screen.queryByRole('textbox', { name: text.answer })).toBeNull();
    await typing.click(screen.getByRole('button', { name: text.save }));
    expect(await field(text.answer)).toHaveFocus();
    expect(screen.getByRole('alert')).toBeVisible();
  });

  it('un mazo que no existe lo dice junto al selector', async () => {
    const typing = userEvent.setup();
    app = await renderApp(`${path}?mazo=no-existe`, { seed: twoDecks });
    await field(text.question);
    const name = screen.getByRole('button', { name: /^Mazo / }).textContent;
    expect(screen.getByText(text.deckMissing(name))).toBeVisible();
    // Al elegir uno ya no hace falta
    await typing.click(screen.getByRole('button', { name: /^Mazo / }));
    await typing.click(await screen.findByRole('menuitemcheckbox', { name: 'Bioquímica' }));
    await waitFor(() => {
      expect(screen.queryByText(text.deckMissing('Bioquímica'))).toBeNull();
    });
    expect(screen.queryByText(text.deckMissing(name))).toBeNull();
  });

  it('cambiar de mazo conserva lo escrito y guarda en el elegido', async () => {
    const typing = userEvent.setup();
    app = await renderApp(path, { seed: twoDecks });
    const question = await field(text.question);
    await typing.type(question, 'Una nueva');
    const target = await deckId('Bioquímica');
    const menu = screen.getByRole('button', { name: /^Mazo / });
    await typing.click(menu);
    await typing.click(await screen.findByRole('menuitemcheckbox', { name: 'Bioquímica' }));
    expect(await screen.findByRole('button', { name: text.deck('Bioquímica') })).toBeVisible();
    expect(await field(text.question)).toHaveValue('Una nueva');
    await typing.type(screen.getByRole('textbox', { name: text.answer }), 'Aquí');
    await typing.click(screen.getByRole('button', { name: text.saveAndNew }));
    await screen.findByText(text.saved(1), undefined, WAIT);
    const saved = (await liveNotes(app.api)).find((note) => note.deckId === target);
    expect(saved).toBeDefined();
  });

  it('convierte la palabra elegida en hueco y la vista previa enseña la tarjeta', async () => {
    const typing = userEvent.setup();
    app = await renderApp(path, { seed: twoDecks });
    await field(text.question);
    await typing.click(screen.getByRole('radio', { name: text.kinds.cloze }));
    const area = (await field(text.clozeText)) as HTMLTextAreaElement;
    await typing.type(area, 'La glucólisis ocurre en el citosol');
    area.setSelectionRange(24, 34);
    await typing.click(screen.getByRole('button', { name: text.makeCloze }));
    expect(area).toHaveValue('La glucólisis ocurre en {{c1::el citosol}}');
    expect(screen.getByText(text.clozeMade('el citosol'))).toBeVisible();
    await typing.click(screen.getByRole('button', { name: text.preview }));
    expect(screen.queryByText(/el citosol\}\}/)).toBeNull();
    await typing.click(screen.getByRole('button', { name: text.showAnswer }));
    expect(screen.getByRole('button', { name: text.showQuestion })).toBeVisible();
    // Regresar a escribir conserva todo
    await typing.click(screen.getByRole('button', { name: text.keepWriting }));
    expect(await field(text.clozeText)).toHaveValue('La glucólisis ocurre en {{c1::el citosol}}');
  });

  it('salir con algo escrito pregunta antes', async () => {
    const typing = userEvent.setup();
    app = await renderApp(path, { seed: twoDecks });
    await typing.type(await field(text.question), 'A medias');
    await typing.click(screen.getByRole('link', { name: /^Volver a / }));
    const alert = await screen.findByRole('alertdialog');
    await typing.click(within(alert).getByRole('button', { name: t.decks.editor.unsaved.stay }));
    expect(app.router.state.location.pathname).toBe(path);
    expect(await field(text.question)).toHaveValue('A medias');
  });

  it('sin un curso activo no deja escribir', async () => {
    access.current = { open: false, failed: false, retry: () => undefined };
    app = await renderApp(path);
    expect(
      await screen.findByRole('heading', { level: 1, name: text.newTitle }, WAIT),
    ).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByText(text.loading)).toBeNull();
    });
    expect(screen.queryByRole('textbox', { name: text.question })).toBeNull();
  });
});

describe('editar y borrar', () => {
  it.each([
    { where: 'en el teléfono', fine: false },
    { where: 'en computadora', fine: true },
  ])('$where, abrir una de la lista la lleva a la vista', async ({ fine }) => {
    pointer(fine);
    const scrolled = vi.fn();
    // jsdom no lo trae
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        scrolled(this.textContent);
      },
    });
    const typing = userEvent.setup();
    app = await renderApp(path, { seed: twoDecks });
    await field(text.question);
    scrolled.mockClear();
    await typing.click(
      await screen.findByRole('button', {
        name: t.decks.editor.editNote('¿Qué irriga el nodo sinusal?'),
      }),
    );
    const title = await screen.findByRole('heading', { level: 1, name: text.editTitle });
    expect(scrolled).toHaveBeenCalledWith(text.editTitle);
    // En el teléfono el foco no abre el teclado
    expect(fine ? await field(text.question) : title).toHaveFocus();
  });

  it('abrir una tarjeta no regresa la lista al principio', async () => {
    const typing = userEvent.setup();
    app = await renderApp(path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 62, suspended: 0 });
      },
    });
    await field(text.question);
    const list = screen.getByRole('region', { name: text.list });
    const rows = () => within(list).getAllByRole('listitem');
    expect(rows()).toHaveLength(60);
    await typing.click(within(list).getByRole('button', { name: text.more }));
    expect(rows()).toHaveLength(62);
    await typing.click(
      within(list).getByRole('button', { name: t.decks.editor.editNote('Pregunta 30') }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: text.editTitle })).toBeVisible();
    expect(list).toBeInTheDocument();
    expect(rows()).toHaveLength(62);
  });

  it('desde la lista abre la tarjeta, guarda los cambios y vuelve a una nueva', async () => {
    const typing = userEvent.setup();
    app = await renderApp(path, { seed: twoDecks });
    await field(text.question);
    await typing.click(
      await screen.findByRole('button', {
        name: t.decks.editor.editNote('¿Qué irriga el nodo sinusal?'),
      }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: text.editTitle })).toBeVisible();
    const answer = await field(text.answer);
    expect(answer).toHaveValue('La coronaria derecha');
    await typing.type(answer, ' casi siempre');
    await typing.click(screen.getByRole('button', { name: t.decks.editor.saveChanges }));
    expect(await screen.findByText(text.savedChanges, undefined, WAIT)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: text.newTitle })).toBeVisible();
    const [note] = await liveNotes(app.api);
    expect(note?.kind === 'basic' ? note.back : '').toContain('La coronaria derecha casi siempre');
  });

  it('borrar pide confirmación y conservar la deja', async () => {
    const typing = userEvent.setup();
    app = await renderApp(path, { seed: twoDecks });
    const { api } = app;
    const remove = await screen.findByRole(
      'button',
      { name: t.decks.editor.deleteNote('¿Qué irriga el nodo sinusal?') },
      WAIT,
    );
    await typing.click(remove);
    await typing.click(await screen.findByRole('button', { name: text.keep }));
    expect(await liveNotes(api)).toHaveLength(1);
    await typing.click(remove);
    await typing.click(await screen.findByRole('button', { name: text.remove }));
    await waitFor(async () => {
      expect(await liveNotes(api)).toHaveLength(0);
    });
    expect(await screen.findByText(text.removed, undefined, WAIT)).toBeInTheDocument();
  });

  it('una tarjeta que ya no existe lo dice y ofrece escribir una nueva', async () => {
    app = await renderApp(`${path}?nota=no-existe`, { seed: twoDecks });
    expect(await screen.findByText(text.missing, undefined, WAIT)).toBeVisible();
    expect(screen.getByRole('link', { name: text.newTitle })).toBeVisible();
  });
});
