// @vitest-environment jsdom
// Mazos en pregrado. Solo los mazos del alumno, que crea, sube y exporta. Los precargados son del ENARM, por
// especialidad, y no salen ni los empacados en la app ni los de la nube. Se prueban en tests/enarm-en-pausa
import 'fake-indexeddb/auto';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import { fakeRpc } from '@/data/testing/bankCloud';
import { subscribe } from '@/data/testing/fixtures';
import { seedManualCards } from '@/data/testing/seedCards';
import { createManualDeck, saveManualNote } from '@/data/usecases/manualDecks';
import { topicTaxonomy } from '@/demo/content';
import { deckCatalogText } from '@/i18n/cloudDecks';
import { deckStatsText } from '@/i18n/deckStats';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { studyHubText } from '@/i18n/lanes/studyHub';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  holder.cloud = null;
  localStorage.clear();
  useCloud.setState({ state: { status: 'off' } });
});

/** Las especialidades del ENARM, que son las ramas de los mazos precargados */
const SPECIALTIES = topicTaxonomy.branches.map((branch) => branch.name);

/** Abre el menú de tres puntos de un mazo */
async function openMenu(name: string) {
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole('button', { name: studyHubText.decks.more(name) }, WAIT),
  );
  return within(await screen.findByRole('menu'));
}

function expectNoCatalog() {
  expect(screen.queryByRole('region', { name: t.decks.preloadedTitle })).toBeNull();
  expect(screen.queryByRole('region', { name: deckCatalogText.title })).toBeNull();
  expect(screen.queryByText(t.freePlan.catalog.notice)).toBeNull();
  expect(screen.queryByRole('button', { name: t.decks.follow })).toBeNull();
  const visible = document.body.textContent;
  // Ni la lista ni un texto que la mencione, como la descripción de la pantalla
  expect(visible).not.toMatch(/precargad/i);
  expect(SPECIALTIES.filter((name) => visible.includes(name))).toEqual([]);
}

describe.runIf(isPregradoBuild())('Mazos en pregrado', () => {
  it('muestra los mazos del alumno, crear, subir y exportar, sin los precargados', async () => {
    const user = userEvent.setup();
    app = await renderApp(SCREENS.decks.path, {
      seed: async (api, student) => {
        await subscribe(api, student);
        const deck = await createManualDeck(api, student, { name: 'Mi mazo de histología' });
        const inside = await createManualDeck(api, student, {
          name: 'Epitelios',
          parentId: deck.id,
        });
        await saveManualNote(api, student, {
          deckId: inside.id,
          draft: { kind: 'basic', front: 'Frente', back: 'Reverso' },
        });
      },
    });
    const own = within(await screen.findByRole('region', { name: t.decks.yoursTitle }, WAIT));
    // Cada mazo va en un renglón con Repasar y su menú. El de arriba cuenta las tarjetas del de adentro y las repasa juntas
    expect(
      await own.findByRole(
        'button',
        { name: studyHubText.decks.reviewOf('Mi mazo de histología') },
        WAIT,
      ),
    ).toBeVisible();
    expect(
      own.queryByRole('button', { name: studyHubText.decks.reviewOf('Epitelios') }),
    ).toBeNull();
    expect(own.getAllByText(deckStatsText.status({ total: 1, due: 0, fresh: 1 }))).toHaveLength(2);
    expect(own.queryByText(t.decks.editor.empty)).toBeNull();
    // Las cifras de arriba se fueron, y el mazo no se repite en otra tarjeta
    expect(screen.queryByRole('region', { name: t.decks.summary.label })).toBeNull();
    expect(screen.queryByRole('region', { name: deckStatsText.list.title })).toBeNull();

    // Lo demás está en el menú. Las estadísticas se abren bajo el renglón, con el foco, y al cerrar vuelve al menú
    await user.click(
      (await openMenu('Mi mazo de histología')).getByRole('menuitem', { name: t.deckStats.title }),
    );
    const stats = await own.findByRole('group', {
      name: `${t.deckStats.title}. Mi mazo de histología`,
    });
    await waitFor(() => {
      expect(stats).toHaveFocus();
    });
    expect(within(stats).getByText(t.deckStats.dueToday)).toBeVisible();
    await user.click(within(stats).getByRole('button', { name: t.decks.editor.close }));
    expect(
      own.getByRole('button', { name: studyHubText.decks.more('Mi mazo de histología') }),
    ).toHaveFocus();
    await user.click(
      (await openMenu('Mi mazo de histología')).getByRole('menuitem', { name: t.decks.deleteDeck }),
    );
    expect(await own.findByText(t.decks.confirmDelete('Mi mazo de histología'))).toBeVisible();
    await user.click(own.getByRole('button', { name: t.decks.confirmDeleteNo }));
    expect(await screen.findByLabelText(t.importer.fileLabel, undefined, WAIT)).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: t.exporter.title }, WAIT)).toBeVisible();
    expectNoCatalog();
    // Sin planes a la venta, Tarjetas con IA no sale, ni su candado sin salida, aunque la cuenta traiga un plan
    expect(screen.queryByRole('region', { name: t.aiCards.title })).toBeNull();
    expect(screen.queryByText(t.billing.featureLocked(t.billing.featureNames.aiCards))).toBeNull();
    expect(screen.queryByText(t.freePlan.soon)).toBeNull();

    // Crear va plegado tras su botón, y al abrirlo se escribe de una vez
    expect(own.queryByLabelText(t.decks.nameLabel)).toBeNull();
    await user.click(own.getByRole('button', { name: t.decks.createTitle }));
    expect(own.getByLabelText(t.decks.nameLabel)).toHaveFocus();
    await user.type(own.getByLabelText(t.decks.nameLabel), 'Mi mazo de embriología');
    await user.click(own.getByRole('button', { name: t.decks.createButton }));
    // Al crearlo se abre la pantalla de su tarjeta nueva, para escribir la primera de una vez
    const { router } = app;
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(shellNavText.paths.cardEditor);
    }, WAIT);
    const created = new URLSearchParams(router.state.location.search).get('mazo');
    expect(created).toBeTruthy();
    // De regreso en Mazos el nuevo está en la lista y Editar tarjetas lleva a la misma pantalla
    await act(() => router.navigate(SCREENS.decks.path));
    expect(
      (await openMenu('Mi mazo de embriología')).getByRole('menuitem', {
        name: studyHubText.deck.addCard,
      }),
    ).toHaveAttribute('href', `${shellNavText.paths.cardEditor}?mazo=${created ?? ''}`);
    expectNoCatalog();
  });

  it('sin curso activo queda en consulta. Se ven los mazos y se exportan, sin crear, editar, subir ni IA', async () => {
    // La cuenta conectada y sin ningún acceso vigente
    holder.cloud = fakeRpc({ my_access: () => [] });
    writeStoredFlags({ coursePlans: true });
    useCloud.setState({
      state: {
        status: 'linked',
        identity: { authId: 'cuenta', email: 'ana@ejemplo.mx', role: 'student', alias: 'Ana' },
      },
    });
    app = await renderApp(SCREENS.decks.path, {
      seed: async (api, student) => {
        await subscribe(api, student);
        const deck = await createManualDeck(api, student, { name: 'Mi mazo de histología' });
        await saveManualNote(api, student, {
          deckId: deck.id,
          draft: { kind: 'basic', front: 'Frente', back: 'Reverso' },
        });
      },
    });
    const readOnly = contentLaneText.toolsLock.readOnly.mazos;
    const notice = within(await screen.findByRole('region', { name: readOnly.title }, WAIT));
    expect(notice.getByText(readOnly.body)).toBeVisible();
    expect(notice.getByRole('link', { name: contentLaneText.toolsLock.goToStore })).toHaveAttribute(
      'href',
      '/cursos',
    );
    // Sus mazos siguen a la vista y se pueden exportar
    const own = within(screen.getByRole('region', { name: t.decks.yoursTitle }));
    expect(await own.findByText('Mi mazo de histología', undefined, WAIT)).toBeVisible();
    expect(await screen.findByRole('region', { name: t.exporter.title }, WAIT)).toBeVisible();
    // Nada de crear, editar, organizar ni borrar
    expect(own.queryByLabelText(t.decks.nameLabel)).toBeNull();
    expect(own.queryByRole('button', { name: t.decks.createButton })).toBeNull();
    const menu = await openMenu('Mi mazo de histología');
    expect(menu.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      deckStatsText.actions.search,
      t.deckStats.title,
    ]);
    await userEvent.setup().keyboard('{Escape}');
    // Subir y Tarjetas con IA no salen. El aviso de arriba es el único candado de la pantalla
    expect(screen.queryByRole('heading', { name: t.importer.title })).toBeNull();
    expect(
      screen.queryByRole('region', { name: contentLaneText.toolsLock.importar.title }),
    ).toBeNull();
    expect(screen.queryByLabelText(t.importer.fileLabel)).toBeNull();
    expect(screen.queryByRole('region', { name: t.aiCards.title })).toBeNull();
  });

  it('Repasar de un mazo empieza la sesión de una vez, solo con las suyas, y Atrás regresa a Mazos', async () => {
    app = await renderApp(SCREENS.decks.path, {
      seed: async (api, student) => {
        await subscribe(api, student);
        for (const [name, count] of [
          ['Histología', 1],
          ['Embriología', 2],
        ] as const) {
          const deck = await createManualDeck(api, student, { name });
          for (let index = 0; index < count; index += 1) {
            await saveManualNote(api, student, {
              deckId: deck.id,
              draft: { kind: 'basic', front: `${name} ${index}`, back: 'Reverso' },
            });
          }
        }
      },
    });
    const { router } = app;
    const user = userEvent.setup();
    const name = studyHubText.decks.reviewOf('Histología');
    await user.click(await screen.findByRole('button', { name }, WAIT));
    expect(await screen.findByText(t.review.progress(1, 1), undefined, WAIT)).toBeVisible();
    expect(router.state.location.pathname).toBe(shellNavText.paths.reviewSession);
    await act(() => router.navigate(-1));
    expect(await screen.findByRole('button', { name }, WAIT)).toBeVisible();
    expect(router.state.location.pathname).toBe(SCREENS.decks.path);
  });

  it('Estudiarlo completo, en el menú del mazo, abre la sesión con todas las suyas aunque pasen del límite de hoy', async () => {
    const count = DEFAULT_THRESHOLDS.fsrs.newCardsPerDay + 2;
    const name = 'Histología';
    app = await renderApp(SCREENS.decks.path, {
      seed: async (api, student) => {
        await subscribe(api, student);
        const { deckId } = await seedManualCards(api, student, { count, suspended: 0 });
        const deck = await api.repos.decks.get(deckId);
        if (deck) await api.repos.decks.put({ ...deck, name });
      },
    });
    const { router } = app;
    const user = userEvent.setup();
    await screen.findByRole('button', { name: studyHubText.decks.reviewOf(name) }, WAIT);
    await user.click(screen.getByRole('button', { name: studyHubText.decks.more(name) }));
    await user.click(await screen.findByRole('menuitem', { name: deckStatsText.actions.topic }));
    expect(await screen.findByText(t.review.progress(1, count), undefined, WAIT)).toBeVisible();
    await act(() => router.navigate(-1));
    await screen.findByRole('button', { name: studyHubText.decks.more(name) }, WAIT);
    expect(router.state.location.pathname).toBe(SCREENS.decks.path);
  });

  it('con los planes a la venta sí sale Tarjetas con IA', async () => {
    writeStoredFlags({ coursePlans: true });
    app = await renderApp(SCREENS.decks.path, {
      seed: async (api, student) => {
        await subscribe(api, student);
      },
    });
    expect(await screen.findByRole('region', { name: t.aiCards.title }, WAIT)).toBeVisible();
  });

  it('con la cuenta conectada y el catálogo de la nube prendido tampoco sale ni se le pide al servidor', async () => {
    const list = vi.fn(() => ({ canDownload: true, decks: [] }));
    holder.cloud = fakeRpc({ deck_catalog_list: list });
    writeStoredFlags({ deckCatalogCloud: true });
    useCloud.setState({
      state: {
        status: 'linked',
        identity: { authId: 'cuenta', email: 'ana@ejemplo.mx', role: 'student', alias: 'Ana' },
      },
    });
    app = await renderApp(SCREENS.decks.path);
    await screen.findByRole('region', { name: t.decks.yoursTitle }, WAIT);
    await waitFor(() => {
      expect(screen.getByText(t.decks.noneYet)).toBeVisible();
    }, WAIT);
    expectNoCatalog();
    expect(list).not.toHaveBeenCalled();
  });
});
