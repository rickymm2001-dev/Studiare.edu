// @vitest-environment jsdom
// Repasar y Mazos en una sola pantalla, con la bandera studyHub prendida. Se prueba en la app completa, con los datos de
// este dispositivo
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { usePlanCheck } from '@/app/planCheck';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import type { DataApi } from '@/data/context';
import type { User } from '@/data/schemas/people';
import { fakeRpc } from '@/data/testing/bankCloud';
import { subscribe } from '@/data/testing/fixtures';
import { seedManualCards, seedOverdueCards } from '@/data/testing/seedCards';
import { createManualDeck, saveManualNote } from '@/data/usecases/manualDecks';
import { t } from '@/i18n/es-MX';
import { studyHubText as text } from '@/i18n/lanes/studyHub';
import { DESKTOP_QUERY } from '@/ui/hooks/use-media-query';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

let app: RenderedApp | undefined;
beforeEach(() => {
  writeStoredFlags({ studyHub: true });
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await resetApp(app?.api);
  app = undefined;
  holder.cloud = null;
  localStorage.clear();
  useCloud.setState({ state: { status: 'off' } });
  usePlanCheck.setState({ checkedFor: null });
});

function asDesktop() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === DESKTOP_QUERY,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

/** La cuenta conectada y sin ningún acceso vigente */
function withoutCourse() {
  holder.cloud = fakeRpc({ my_access: () => [] });
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId: 'cuenta', email: 'ana@ejemplo.mx', role: 'student', alias: 'Ana' },
    },
  });
  usePlanCheck.setState({ checkedFor: 'cuenta' });
}

type Seed = (api: DataApi, user: User) => Promise<void>;

async function open(seed?: Seed, path = '/repasar') {
  app = await renderApp(path, {
    seed: async (api, student) => {
      await subscribe(api, student);
      await seed?.(api, student);
    },
  });
  return app;
}

/** Histología con dos tarjetas y Embriología vacío */
const twoDecks: Seed = async (api, user) => {
  const histology = await createManualDeck(api, user, { name: 'Histología' });
  await createManualDeck(api, user, { name: 'Embriología' });
  for (const [front, back] of [
    ['Epitelio del intestino', 'Cilíndrico simple'],
    ['Epitelio de la vejiga', 'Urotelio'],
  ] as const) {
    await saveManualNote(api, user, {
      deckId: histology.id,
      draft: { kind: 'basic', front, back },
    });
  }
};

const decksList = async () =>
  within(await screen.findByRole('region', { name: text.decks.title }, WAIT));
const rowButton = (name: string) => new RegExp(`^${name}`);

describe.runIf(isPregradoBuild())('Repasar y Mazos en una sola pantalla', () => {
  it('junta lo de hoy y los mazos, sin las pestañas de antes, y empieza la sesión', async () => {
    asDesktop();
    const user = userEvent.setup();
    const { router } = await open(twoDecks);
    const today = within(await screen.findByRole('region', { name: text.today.title(2) }, WAIT));
    expect(today.getByText(/^Hoy llevas 0 de/)).toBeVisible();
    const tabs = within(screen.getByRole('navigation', { name: text.tabsLabel }));
    expect(tabs.getByRole('link', { name: t.studyTabs.review })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(tabs.queryByRole('link', { name: t.studyTabs.decks })).toBeNull();
    expect(tabs.queryByRole('link', { name: t.studyTabs.explore })).toBeNull();

    const list = await decksList();
    expect(list.getByRole('button', { name: rowButton('Histología') })).toHaveTextContent(
      text.decks.due(2),
    );
    expect(list.getByRole('button', { name: rowButton('Embriología') })).toHaveTextContent(
      text.decks.none,
    );
    // Un mazo sin tarjetas no ofrece repasarse
    expect(list.queryByRole('button', { name: text.decks.reviewOf('Embriología') })).toBeNull();
    expect(list.getByRole('button', { name: text.decks.reviewOf('Histología') })).toBeVisible();

    await user.click(today.getByRole('button', { name: text.today.start(2) }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/repasar/sesion');
    }, WAIT);
    expect(router.state.location.state).toMatchObject({ reviewSession: { mode: 'today' } });
  });

  it('un mazo se abre debajo de lo de hoy, sin perder la lista, y se cierra con Escape', async () => {
    asDesktop();
    const user = userEvent.setup();
    const { router } = await open(twoDecks);
    const list = await decksList();
    const row = list.getByRole('button', { name: rowButton('Histología') });
    await user.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'true');
    const sheet = within(screen.getByRole('region', { name: text.deck.label('Histología') }));
    expect(sheet.getByRole('progressbar', { name: text.deck.seen(0, 2) })).toBeVisible();
    expect(screen.getByRole('region', { name: text.today.title(2) })).toBeVisible();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: text.deck.label('Histología') })).toBeNull();
    expect(row).toHaveAttribute('aria-pressed', 'false');

    // Agregar una tarjeta desde su hoja abre el editor con ese mazo puesto
    await user.click(row);
    await user.click(screen.getByRole('button', { name: text.deck.addCard }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/repasar/tarjeta');
    }, WAIT);
    expect(new URLSearchParams(router.state.location.search).get('mazo')).toMatch(/.+/);
  });

  it('busca mazos y tarjetas ahí mismo, y muestra una tarjeta con lo que se le puede hacer', async () => {
    asDesktop();
    const user = userEvent.setup();
    const { router } = await open(twoDecks);
    await decksList();
    // La diagonal lleva a la búsqueda
    await user.keyboard('/');
    const box = screen.getByRole('searchbox', { name: text.search.label });
    expect(box).toHaveFocus();
    await user.type(box, 'intestino');
    const found = await screen.findByRole('list', { name: text.search.list }, WAIT);
    await waitFor(() => {
      expect(within(found).getAllByRole('listitem')).toHaveLength(1);
    }, WAIT);
    await waitFor(() => {
      expect(new URLSearchParams(router.state.location.search).get('q')).toBe('intestino');
    });
    await user.keyboard('{Enter}');
    const card = within(screen.getByRole('region', { name: text.card.label }));
    expect(card.getByText('Cilíndrico simple')).toBeVisible();

    // Borrarla pregunta antes
    await user.click(card.getByRole('button', { name: text.card.remove }));
    const ask = within(await screen.findByRole('alertdialog', { name: text.card.removeTitle }));
    await user.click(ask.getByRole('button', { name: text.card.remove }));
    expect(await screen.findByText(text.search.none, undefined, WAIT)).toBeVisible();
    expect(await app?.api.repos.notes.list()).toHaveLength(1);

    // Un mazo que se llama así sale arriba y abre su hoja
    await user.clear(box);
    await user.type(box, 'histo');
    await user.click(
      await screen.findByRole('button', { name: text.search.openDeck('Histología') }, WAIT),
    );
    expect(screen.getByRole('region', { name: text.deck.label('Histología') })).toBeVisible();
    expect(await decksList()).toBeTruthy();
  });

  it('un enlace con filtro llega con la búsqueda abierta', async () => {
    asDesktop();
    await open(async (api, user) => {
      await seedManualCards(api, user, { count: 3, suspended: 1 });
    }, '/repasar?estado=suspendidas');
    const found = await screen.findByRole('list', { name: text.search.list }, WAIT);
    expect(within(found).getAllByRole('listitem')).toHaveLength(1);
  });

  it('crea un mazo en el cajón y lo elimina con confirmación', async () => {
    asDesktop();
    const user = userEvent.setup();
    await open(twoDecks);
    const list = await decksList();
    await user.click(list.getByRole('button', { name: text.decks.addDeckLabel }));
    const drawer = within(await screen.findByRole('dialog', { name: text.drawers.addDeck }, WAIT));
    await user.click(drawer.getByRole('button', { name: text.drawers.createDeck }));
    expect(drawer.getByText(t.decks.nameError)).toBeVisible();
    await user.type(drawer.getByLabelText(t.decks.nameLabel), 'Anatomía');
    await user.click(drawer.getByRole('button', { name: text.drawers.createDeck }));
    expect(await list.findByRole('button', { name: rowButton('Anatomía') }, WAIT)).toBeVisible();

    await user.click(list.getByRole('button', { name: text.decks.more('Histología') }));
    await user.click(await screen.findByRole('menuitem', { name: text.deck.remove }));
    const ask = within(await screen.findByRole('alertdialog', undefined, WAIT));
    expect(ask.getByText(text.deck.removeBody(2, 0))).toBeVisible();
    await user.click(ask.getByRole('button', { name: text.deck.remove }));
    await waitFor(() => {
      expect(list.queryByRole('button', { name: rowButton('Histología') })).toBeNull();
    }, WAIT);
  });

  it('en el teléfono el botón de empezar es uno solo y el mazo sube como hoja', async () => {
    const user = userEvent.setup();
    await open(twoDecks);
    const list = await decksList();
    expect(screen.getAllByRole('button', { name: text.today.start(2) })).toHaveLength(1);
    await user.click(list.getByRole('button', { name: rowButton('Histología') }));
    const sheet = within(screen.getByRole('dialog', { name: text.deck.label('Histología') }));
    expect(sheet.getByRole('button', { name: text.decks.review })).toBeVisible();
    await user.click(sheet.getByRole('button', { name: text.deck.close }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('con tarjetas ya repasadas ofrece cambiar fechas y las formas que sí tienen algo', async () => {
    asDesktop();
    const user = userEvent.setup();
    await open(async (api, student) => {
      await seedOverdueCards(api, student, { overdue: 2 });
    });
    await user.click(await screen.findByRole('button', { name: text.today.other }, WAIT));
    expect(await screen.findByRole('menuitem', { name: text.today.onlyNew(0) })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.click(await screen.findByRole('menuitem', { name: text.today.overdue }, WAIT));
    expect(await screen.findByRole('dialog', { name: t.overdue.title }, WAIT)).toBeVisible();
  });

  it('sin tarjetas dice de dónde salen, y con todas suspendidas lleva a verlas', async () => {
    asDesktop();
    await open();
    const empty = within(await screen.findByRole('region', { name: text.today.emptyTitle }, WAIT));
    expect(empty.getByRole('link', { name: text.today.emptyCourses })).toHaveAttribute(
      'href',
      t.lanes.content.paths.myCourses,
    );
    cleanup();
    await resetApp(app?.api);
    writeStoredFlags({ studyHub: true });

    const user = userEvent.setup();
    await open(async (api, student) => {
      await seedManualCards(api, student, { count: 2, suspended: 2 });
    });
    await user.click(await screen.findByRole('button', { name: text.today.suspendedOpen }, WAIT));
    const found = await screen.findByRole('list', { name: text.search.list }, WAIT);
    expect(within(found).getAllByRole('listitem')).toHaveLength(2);
  });

  it('sin curso activo los mazos se consultan y se exportan, sin repasar ni crear', async () => {
    asDesktop();
    withoutCourse();
    const user = userEvent.setup();
    await open(twoDecks);
    const notice = within(
      await screen.findByRole('region', { name: text.today.lockedTitle }, WAIT),
    );
    expect(notice.getByRole('link', { name: text.today.store })).toHaveAttribute(
      'href',
      t.lanes.content.paths.store,
    );
    const list = await decksList();
    expect(list.queryByRole('button', { name: text.decks.reviewOf('Histología') })).toBeNull();
    expect(list.queryByRole('button', { name: text.decks.addCardLabel })).toBeNull();
    await user.click(list.getByRole('button', { name: text.decks.more('Histología') }));
    expect(await screen.findByRole('menuitem', { name: text.deck.download })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: text.deck.remove })).toBeNull();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: text.menu.label }));
    expect(await screen.findByRole('menuitem', { name: text.menu.export })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: text.menu.import })).toBeNull();
  });
});
