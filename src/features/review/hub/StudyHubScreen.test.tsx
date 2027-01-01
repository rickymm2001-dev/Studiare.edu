// @vitest-environment jsdom
// Repasar y Mazos en una sola pantalla, con la bandera studyHub prendida. Se prueba en la app completa, con los datos de
// este dispositivo
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { usePlanCheck } from '@/app/planCheck';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import type { DataApi } from '@/data/context';
import { UserSettingsSchema, type User } from '@/data/schemas/people';
import { createEvent } from '@/data/events/createEvent';
import { fakeRpc } from '@/data/testing/bankCloud';
import { subscribe } from '@/data/testing/fixtures';
import { ensureCourseDecks, saveLessonCard, type LessonContext } from '@/data/usecases/lessonStudy';
import { seedManualCards, seedOverdueCards, seedReturningCards } from '@/data/testing/seedCards';
import { createManualDeck, saveManualNote } from '@/data/usecases/manualDecks';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { studyHubText as text } from '@/i18n/lanes/studyHub';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { reviewPresetState, startReviewState } from '../reviewPreset';
import { StudyTabs } from '../StudyTabs';
import { DESKTOP_QUERY } from '@/ui/hooks/use-media-query';
import { HubTabs } from './HubToolbar';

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

const LESSON: LessonContext = {
  lessonId: '3f2b8c1e-5a4d-4e7f-9b1a-2c3d4e5f6a7b',
  blockId: '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
  courseTitle: 'Anatomía 1',
  lessonTitle: 'Plexo braquial',
  subjectName: 'Anatomía',
};
/** Un curso con una clase, y la clase con una tarjeta */
const courseDecks: Seed = async (api, user) => {
  await saveLessonCard(
    api,
    user,
    LESSON,
    { kind: 'basic', front: 'Deltoides', back: 'Axilar' },
    null,
  );
};

const decksList = async () =>
  within(await screen.findByRole('region', { name: text.decks.title }, WAIT));
const rowButton = (name: string) => new RegExp(`^${name}`);

/** Con todo sembrado, pasa a otra pantalla y desde ahí pide repasar, como lo hacen Inicio y la clase */
async function askFromElsewhere(router: RenderedApp['router'], state: unknown) {
  await decksList();
  await act(() => router.navigate('/ayuda'));
  await waitFor(() => {
    expect(screen.queryByRole('region', { name: text.decks.title })).toBeNull();
  }, WAIT);
  await act(() => router.navigate('/repasar', { state }));
}

describe.runIf(isPregradoBuild())('Repasar y Mazos en una sola pantalla', () => {
  it('junta lo de hoy y los mazos, sin las pestañas de antes, y empieza la sesión', async () => {
    asDesktop();
    const user = userEvent.setup();
    const { router } = await open(twoDecks);
    const today = within(await screen.findByRole('region', { name: text.today.title(2) }, WAIT));
    expect(today.getByText(/^Hoy todavía no repasas\. Tu límite del día es de /)).toBeVisible();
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

  it('cerrar Agregar mazo sin crear nada regresa el foco al botón que lo abrió', async () => {
    asDesktop();
    const user = userEvent.setup();
    await open(twoDecks);
    const list = await decksList();
    const add = await list.findByRole('button', { name: text.decks.addDeckLabel }, WAIT);
    await user.click(add);
    const drawer = within(await screen.findByRole('dialog', { name: text.drawers.addDeck }, WAIT));
    await waitFor(() => {
      expect(drawer.getByLabelText(t.decks.nameLabel)).toHaveFocus();
    });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(add).toHaveFocus();
    });
  });

  it('el botón de Inicio empieza la sesión sin pasar por aquí, y Atrás no la vuelve a abrir', async () => {
    asDesktop();
    const { router } = await open(twoDecks);
    await askFromElsewhere(router, reviewPresetState({ mode: 'today', unitId: null, start: true }));
    await screen.findByText(t.review.progress(1, 2), undefined, WAIT);
    expect(router.state.location.pathname).toBe('/repasar/sesion');
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/ayuda');
  });

  it('sin tarjetas para hoy la petición de empezar se queda en Repasar', async () => {
    asDesktop();
    const { router } = await open(async (api, student) => {
      await createManualDeck(api, student, { name: 'Embriología' });
    });
    await askFromElsewhere(router, reviewPresetState({ mode: 'today', unitId: null, start: true }));
    await decksList();
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(router.state.location.pathname).toBe('/repasar');
  });

  it('cada mazo dice las mismas tarjetas que abre su botón Repasar, con el límite de nuevas completo', async () => {
    asDesktop();
    const user = userEvent.setup();
    const limit = DEFAULT_THRESHOLDS.fsrs.newCardsPerDay;
    await open(async (api, student) => {
      // El primero casi agota el cupo del día y el segundo lo rebasa solo
      for (const [name, count] of [
        ['Histología', limit - 1],
        ['Embriología', limit + 2],
      ] as const) {
        const { deckId } = await seedManualCards(api, student, { count, suspended: 0 });
        const deck = await api.repos.decks.get(deckId);
        if (deck) await api.repos.decks.put({ ...deck, name });
      }
    });
    const list = await decksList();
    expect(
      await screen.findByRole('heading', { name: text.today.title(limit) }, WAIT),
    ).toBeVisible();
    expect(list.getByRole('button', { name: rowButton('Histología') })).toHaveTextContent(
      text.decks.due(limit - 1),
    );
    expect(list.getByRole('button', { name: rowButton('Embriología') })).toHaveTextContent(
      text.decks.due(limit),
    );
    await user.click(list.getByRole('button', { name: text.decks.reviewOf('Embriología') }));
    expect(await screen.findByText(t.review.progress(1, limit), undefined, WAIT)).toBeVisible();
  });

  it('pedir un mazo completo lo abre aunque hoy no le toque ninguna, y pedir las de hoy se queda en su hoja', async () => {
    asDesktop();
    let deckId = '';
    app = await renderApp('/repasar', {
      user: { settings: UserSettingsSchema.parse({ newCardsPerDay: 0 }) },
      seed: async (api, student) => {
        await subscribe(api, student);
        ({ deckId } = await seedManualCards(api, student, { count: 2, suspended: 0 }));
      },
    });
    const { router } = app;
    await askFromElsewhere(router, startReviewState(deckId));
    await decksList();
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(router.state.location.pathname).toBe('/repasar');
    await askFromElsewhere(router, startReviewState(deckId, 'topic'));
    expect(await screen.findByText(t.review.progress(1, 2), undefined, WAIT)).toBeVisible();
  });

  it('quien llega a repasar un mazo lo encuentra abierto, con los que lo contienen desplegados', async () => {
    asDesktop();
    let lessonDeckId = '';
    const { router } = await open(async (api, student) => {
      await courseDecks(api, student);
      ({ lessonDeckId } = await ensureCourseDecks(api, student, LESSON));
    }, '/inicio');
    // La siembra sigue corriendo cuando la app ya está armada
    await waitFor(() => {
      expect(lessonDeckId).not.toBe('');
    }, WAIT);
    await router.navigate('/repasar', {
      state: reviewPresetState({ mode: 'today', unitId: lessonDeckId }),
    });
    const list = await decksList();
    expect(screen.getByRole('region', { name: text.deck.label('Plexo braquial') })).toBeVisible();
    expect(list.getByRole('button', { name: rowButton('Plexo braquial') })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('un curso enseña sus clases con su flecha y con lo que toca en cada una', async () => {
    asDesktop();
    const user = userEvent.setup();
    await open(courseDecks);
    const list = await decksList();
    const course = list.getByRole('button', { name: rowButton('Anatomía 1') });
    expect(course).toHaveTextContent(text.decks.due(1));
    if (list.queryByRole('button', { name: rowButton('Plexo braquial') }) === null)
      await user.click(list.getByRole('button', { name: text.decks.expand('Anatomía 1') }));
    expect(list.getByRole('button', { name: rowButton('Plexo braquial') })).toHaveTextContent(
      text.decks.due(1),
    );
    await user.click(list.getByRole('button', { name: text.decks.collapse('Anatomía 1') }));
    expect(list.queryByRole('button', { name: rowButton('Plexo braquial') })).toBeNull();
  });

  it('con el teclado el foco pasa a la hoja del mazo y regresa a su renglón al cerrarla', async () => {
    asDesktop();
    const user = userEvent.setup();
    await open(twoDecks);
    const row = (await decksList()).getByRole('button', { name: rowButton('Histología') });
    row.focus();
    await user.keyboard('{Enter}');
    const sheet = screen.getByRole('region', { name: text.deck.label('Histología') });
    expect(sheet).toHaveFocus();
    await user.click(within(sheet).getByRole('button', { name: text.deck.close }));
    expect(row).toHaveFocus();
  });

  it('suspende una tarjeta desde su hoja y no deja salir con una edición a medias', async () => {
    asDesktop();
    const user = userEvent.setup();
    await open(twoDecks, '/repasar?q=intestino');
    const found = await screen.findByRole('list', { name: text.search.list }, WAIT);
    await user.click(within(found).getByRole('button'));
    const card = within(screen.getByRole('region', { name: text.card.label }));
    await user.click(await card.findByRole('button', { name: t.cardSearch.panel.suspend }, WAIT));
    expect(
      await card.findByRole('button', { name: t.cardSearch.panel.resume }, WAIT),
    ).toBeVisible();
    expect(card.getByText(t.cardSearch.statusOne.suspended)).toBeVisible();

    await user.click(card.getByRole('button', { name: t.cardSearch.panel.edit }));
    const front = card.getByLabelText(t.decks.editor.front);
    expect(front).toHaveFocus();
    await user.type(front, ' delgado');
    await user.click(screen.getByRole('button', { name: text.search.close }));
    const ask = within(await screen.findByRole('alertdialog'));
    await user.click(ask.getByRole('button', { name: t.decks.editor.unsaved.stay }));
    expect(card.getByLabelText(t.decks.editor.front)).toHaveValue('Epitelio del intestino delgado');
    await user.click(card.getByRole('button', { name: t.cardSearch.panel.save }));
    // Mientras guarda, el mismo texto sigue en el campo. Se espera a que el editor se cierre
    await waitFor(() => {
      expect(card.queryByLabelText(t.decks.editor.front)).toBeNull();
    }, WAIT);
    expect(await card.findByText('Epitelio del intestino delgado', undefined, WAIT)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.search.close }));
    expect(await decksList()).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: text.search.label })).toHaveFocus();
  });

  it('suspende varias a la vez, con las acciones fuera de la tarjeta de resultados', async () => {
    asDesktop();
    const user = userEvent.setup();
    await open(twoDecks, '/repasar?q=epitelio');
    await screen.findByRole('list', { name: text.search.list }, WAIT);
    const results = screen.getByRole('region', { name: text.search.cardsFound(2) });
    await user.click(await screen.findByRole('button', { name: t.cardSearch.selectAll(2) }, WAIT));
    const bulk = screen.getByRole('region', { name: t.cardSearch.actions.title });
    expect(results).not.toContainElement(bulk);
    await user.click(within(bulk).getByRole('button', { name: t.cardSearch.actions.suspend }));
    expect(
      await screen.findByText(t.cardSearch.actions.suspended(2), undefined, WAIT),
    ).toBeVisible();
    await waitFor(() => {
      expect(within(results).getAllByText(t.cardSearch.statusOne.suspended)).toHaveLength(2);
    }, WAIT);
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

    // Eliminarla va en su menú y pregunta antes
    await user.click(card.getByRole('button', { name: text.card.more }));
    await user.click(await screen.findByRole('menuitem', { name: text.card.remove }));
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
    await user.click(await list.findByRole('button', { name: text.decks.addDeckLabel }, WAIT));
    const drawer = within(await screen.findByRole('dialog', { name: text.drawers.addDeck }, WAIT));
    // Abre ya en el nombre, para escribirlo de inmediato
    await waitFor(() => {
      expect(drawer.getByLabelText(t.decks.nameLabel)).toHaveFocus();
    });
    await user.click(drawer.getByRole('button', { name: text.drawers.createDeck }));
    expect(drawer.getByText(t.decks.nameError)).toBeVisible();
    await user.type(drawer.getByLabelText(t.decks.nameLabel), 'Anatomía');
    await user.click(drawer.getByRole('button', { name: text.drawers.createDeck }));
    expect(await list.findByRole('button', { name: rowButton('Anatomía') }, WAIT)).toBeVisible();
    // Se abre de una vez, con lo que sigue por hacer, y el foco pasa a su hoja
    const sheet = await screen.findByRole('region', { name: text.deck.label('Anatomía') }, WAIT);
    expect(within(sheet).getByRole('button', { name: text.deck.addCard })).toBeVisible();
    await waitFor(() => {
      expect(sheet).toHaveFocus();
    });

    await user.click(list.getByRole('button', { name: text.decks.more('Histología') }));
    await user.click(await screen.findByRole('menuitem', { name: text.deck.remove }));
    const ask = within(await screen.findByRole('alertdialog', undefined, WAIT));
    expect(ask.getByText(text.deck.removeBody(2, 0))).toBeVisible();
    await user.click(ask.getByRole('button', { name: text.deck.remove }));
    await waitFor(() => {
      expect(list.queryByRole('button', { name: rowButton('Histología') })).toBeNull();
    }, WAIT);
  });

  it('en el teléfono un mazo creado dentro de otro sube como hoja, y al cerrarla el foco va a su renglón', async () => {
    const user = userEvent.setup();
    await open(twoDecks);
    const list = await decksList();
    await user.click(await list.findByRole('button', { name: text.decks.addDeckLabel }, WAIT));
    const drawer = within(await screen.findByRole('dialog', { name: text.drawers.addDeck }, WAIT));
    await user.type(drawer.getByLabelText(t.decks.nameLabel), 'Tejidos');
    await user.selectOptions(drawer.getByLabelText(t.decks.parentLabel), 'Histología');
    await user.click(drawer.getByRole('button', { name: text.drawers.createDeck }));
    const sheet = within(
      await screen.findByRole('dialog', { name: text.deck.label('Tejidos') }, WAIT),
    );
    expect(sheet.getByRole('button', { name: text.deck.addCard })).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(list.getByRole('button', { name: rowButton('Tejidos') })).toHaveFocus();
    });
  });

  it('en el teléfono el botón de empezar es uno solo y el mazo sube como hoja', async () => {
    const user = userEvent.setup();
    await open(twoDecks);
    const list = await decksList();
    // El total de hoy llega un poco después que la lista de mazos
    expect(await screen.findAllByRole('button', { name: text.today.start(2) }, WAIT)).toHaveLength(
      1,
    );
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

  it('con lo de hoy hecho dice cuántas regresan hoy y en cuánto, sin mandar a mañana', async () => {
    asDesktop();
    await open(async (api, student) => {
      await seedReturningCards(api, student, { count: 2, inMinutes: 10 });
    });
    const today = within(
      await screen.findByRole('region', { name: reviewStudyText.returning.waitingTitle(2) }, WAIT),
    );
    expect(today.getByText(/La primera regresa en (9|10) min/)).toBeVisible();
    expect(today.queryByText(/mañana/)).toBeNull();
    // Todavía no se cumple su tiempo, así que no ofrece repasarlas
    expect(today.queryByRole('button', { name: reviewStudyText.returning.start(2) })).toBeNull();
    // Lo que lleva y su tope van en frases aparte, para que el tope no se lea como lo que falta
    expect(
      today.getByText(/^Hoy llevas 2 tarjetas, 2 nuevas\. Tu límite del día es de /),
    ).toBeVisible();
  });

  it('al cumplirse su tiempo se pueden repasar, aunque la cola del día ya no las traiga', async () => {
    asDesktop();
    const user = userEvent.setup();
    const { router } = await open(async (api, student) => {
      await seedReturningCards(api, student, { count: 2, inMinutes: -1 });
    });
    const today = within(
      await screen.findByRole('region', { name: reviewStudyText.returning.readyTitle(2) }, WAIT),
    );
    await user.click(today.getByRole('button', { name: reviewStudyText.returning.start(2) }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(shellNavText.paths.reviewSession);
    }, WAIT);
    expect(await screen.findByText(t.review.progress(1, 2), undefined, WAIT)).toBeVisible();
  });

  it('en Apuntes y en el simulador salen las mismas pestañas que en Repasar', () => {
    writeStoredFlags({ studyHub: true, courseArea: true, partialExam: true });
    const tabsOf = (tabs: ReactElement) => {
      const view = render(<MemoryRouter initialEntries={['/apuntes']}>{tabs}</MemoryRouter>);
      const nav = within(view.container).getByRole('navigation');
      const found = within(nav)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]);
      view.unmount();
      return found;
    };
    const here = tabsOf(<HubTabs />);
    expect(here.map(([label]) => label)).not.toContain(t.studyTabs.decks);
    expect(tabsOf(<StudyTabs />)).toEqual(here);
  });

  it('las direcciones de Mazos y de Buscar tarjetas llegan aquí, con la búsqueda abierta la segunda', async () => {
    asDesktop();
    await open(twoDecks, '/mazos');
    await decksList();
    expect(app?.router.state.location.pathname).toBe('/repasar');
    cleanup();
    await resetApp(app?.api);
    writeStoredFlags({ studyHub: true });

    await open(twoDecks, '/mazos/explorar?q=vejiga');
    const found = await screen.findByRole('list', { name: text.search.list }, WAIT);
    expect(await within(found).findAllByRole('listitem')).toHaveLength(1);
    // Con una sola, en singular
    expect(screen.getByRole('button', { name: 'Seleccionar la que coincide' })).toBeVisible();
    expect(app?.router.state.location.pathname).toBe('/repasar');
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

  it('las que se olvidan de un mazo llevan a la búsqueda ya filtrada', async () => {
    asDesktop();
    const user = userEvent.setup();
    const { router } = await open(async (api, student) => {
      const { deckId, overdueIds } = await seedOverdueCards(api, student, { overdue: 2 });
      await api.recordEvent(
        createEvent(
          'card_reviewed',
          {
            cardId: overdueIds[0] ?? '',
            deckId,
            source: 'card',
            rating: 'again',
            confidence: null,
            msToReveal: 3000,
            msToRate: 2000,
            stateBefore: null,
            stateAfter: {
              due: new Date(Date.now() - 60_000).toISOString(),
              stability: 1,
              difficulty: 9,
              scheduledDays: 1,
              learningSteps: 0,
              reps: 20,
              lapses: 12,
              state: 'review',
              lastReview: new Date(Date.now() - 86_400_000).toISOString(),
            },
          },
          { userId: student.id, tz: student.timeZone },
        ),
      );
    });
    const list = await decksList();
    await user.click(list.getByRole('button', { name: rowButton('Mazo con suspendidas') }));
    const link = document.querySelector<HTMLAnchorElement>('a[href*="estado=sanguijuelas"]');
    expect(link).not.toBeNull();
    if (link) await user.click(link);
    const found = await screen.findByRole('list', { name: text.search.list }, WAIT);
    await waitFor(() => {
      expect(within(found).getAllByRole('listitem')).toHaveLength(1);
    }, WAIT);
    expect(new URLSearchParams(router.state.location.search).get('mazo')).toMatch(/.+/);
  });
});
