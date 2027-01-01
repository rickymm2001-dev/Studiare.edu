// @vitest-environment jsdom
// El estado de los mazos en la pantalla unida, con studyHub y reviewEventsV2 prendidas. Con la segunda apagada la lista es la
// de siempre
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import type { DataApi } from '@/data/context';
import { createEvent } from '@/data/events/createEvent';
import type { User } from '@/data/schemas/people';
import { newId, subscribe } from '@/data/testing/fixtures';
import { seedManualCards, seedOverdueCards } from '@/data/testing/seedCards';
import { changeDeckState } from '@/data/usecases/deckState';
import { t } from '@/i18n/es-MX';
import { studyHubText as text } from '@/i18n/lanes/studyHub';
import { DESKTOP_QUERY } from '@/ui/hooks/use-media-query';

// jsdom no trae la captura del puntero que usa el aviso al tocar su botón
Element.prototype.hasPointerCapture = () => false;
vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };
const states = text.states;

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await resetApp(app?.api);
  app = undefined;
  localStorage.clear();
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

type Ids = Record<'histology' | 'embryology', string>;
type Seed = (api: DataApi, user: User, ids: Ids) => Promise<void>;

/** Histología con 2 nuevas y Embriología con 3 vencidas y 1 nueva */
async function open(seed?: Seed) {
  const ids: Ids = { histology: '', embryology: '' };
  app = await renderApp('/repasar', {
    seed: async (api, user) => {
      await subscribe(api, user);
      ids.histology = (await seedManualCards(api, user, { count: 2, suspended: 0 })).deckId;
      ids.embryology = (await seedOverdueCards(api, user, { overdue: 3, unseen: 1 })).deckId;
      for (const [id, name] of [
        [ids.histology, 'Histología'],
        [ids.embryology, 'Embriología'],
      ] as const) {
        const deck = await api.repos.decks.get(id);
        if (deck) await api.repos.decks.put({ ...deck, name });
      }
      await seed?.(api, user, ids);
    },
  });
  const { api, user } = app;
  const changes = async () =>
    (await api.repos.events.query({ userId: user.id, types: ['deck_state_changed'] })).map(
      (event) => event.payload,
    );
  return { ids, changes, router: app.router };
}

const list = () => screen.findByRole('region', { name: text.decks.title }, WAIT);
const group = (state: keyof typeof states.names) =>
  screen.findByRole('region', { name: states.names[state] }, WAIT);
const row = (area: HTMLElement, name: string) =>
  within(area).getByRole('button', { name: new RegExp(`^${name}`) });
const today = (n: number) => screen.findByRole('heading', { name: text.today.title(n) }, WAIT);

it('con reviewEventsV2 apagada la lista no habla de estados', async () => {
  asDesktop();
  writeStoredFlags({ studyHub: true });
  await open(async (api, user, ids) => {
    // Aunque ya hubiera uno que llegó de otro dispositivo. Sin el botón para cambiarlo no habría cómo activarlo
    await api.repos.events.append(
      createEvent(
        'deck_state_changed',
        { deckIds: [ids.histology], state: 'paused' },
        { userId: user.id, tz: user.timeZone },
      ),
    );
  });
  if (!isPregradoBuild()) return;
  await list();
  await today(6);
  expect(screen.queryByRole('group', { name: states.filter })).toBeNull();
  expect(
    screen.queryByRole('button', { name: states.of('Histología', states.names.active) }),
  ).toBeNull();
});

describe.runIf(isPregradoBuild())('con las dos banderas prendidas', () => {
  const flags = () => {
    asDesktop();
    writeStoredFlags({ studyHub: true, reviewEventsV2: true });
  };

  it('pausar un mazo lo pasa a su grupo, quita sus tarjetas de hoy y se puede deshacer', async () => {
    flags();
    const user = userEvent.setup();
    const { ids, changes } = await open();
    const active = await group('active');
    await today(6);
    expect(row(active, 'Embriología')).toHaveTextContent(text.decks.due(4));

    await user.click(
      within(active).getByRole('button', { name: states.of('Embriología', states.names.active) }),
    );
    const chosen = await screen.findByRole('menuitemcheckbox', { name: /^Activo/ });
    expect(chosen).toBeChecked();
    await user.click(screen.getByRole('menuitemcheckbox', { name: /^En pausa/ }));

    const paused = await group('paused');
    expect(row(paused, 'Embriología')).toHaveTextContent(text.decks.held(4));
    expect(row(await group('active'), 'Histología')).toBeVisible();
    await today(2);
    // En pausa no ofrece Repasar, pero sí estudiarlo completo
    expect(
      within(paused).queryByRole('button', { name: text.decks.reviewOf('Embriología') }),
    ).toBeNull();
    expect(
      within(paused).getByRole('button', { name: text.decks.studyAllOf('Embriología') }),
    ).toBeVisible();
    // El foco no se pierde con el renglón que se movió
    await waitFor(() => {
      expect(row(paused, 'Embriología')).toHaveFocus();
    });
    expect(await changes()).toEqual([{ deckIds: [ids.embryology], state: 'paused' }]);

    expect(
      await screen.findByText(states.moved('Embriología', states.names.paused)),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: states.undo }));
    await today(6);
    expect(await changes()).toEqual([
      { deckIds: [ids.embryology], state: 'paused' },
      { deckIds: [ids.embryology], state: 'active' },
    ]);
  });

  it('la sesión de hoy trae las mismas que dice la pantalla', async () => {
    flags();
    const user = userEvent.setup();
    await open(async (api, student, ids) => {
      await changeDeckState(api, student, [ids.histology], 'paused');
      await changeDeckState(api, student, [ids.embryology], 'maintenance');
    });
    // De Embriología llegan las 3 vencidas y no la nueva
    await today(3);
    expect(row(await group('maintenance'), 'Embriología')).toHaveTextContent(text.decks.due(3));
    await user.click(screen.getByRole('button', { name: text.today.start(3) }));
    expect(await screen.findByText(t.review.progress(1, 3), undefined, WAIT)).toBeVisible();
  });

  it('un curso con clases en dos estados sale en los dos, y estudiar o mover cada renglón solo toca las suyas', async () => {
    flags();
    const user = userEvent.setup();
    const { ids, changes } = await open(async (api, student, seeded) => {
      const course = await api.repos.decks.get(seeded.histology);
      if (!course) throw new Error('Falta el mazo');
      const parentId = newId();
      await api.repos.decks.put({ ...course, id: parentId, name: 'Morfología' });
      for (const id of [seeded.histology, seeded.embryology]) {
        const deck = await api.repos.decks.get(id);
        if (deck) await api.repos.decks.put({ ...deck, parentId });
      }
      await changeDeckState(api, student, [seeded.embryology], 'paused');
    });
    const active = await group('active');
    const paused = await group('paused');
    expect(row(active, 'Morfología')).toHaveTextContent(text.decks.due(2));
    expect(within(active).queryByRole('button', { name: /^Embriología/ })).toBeNull();
    expect(row(paused, 'Morfología')).toHaveTextContent(text.decks.held(4));

    // La hoja dice cuántas de sus clases están así
    await user.click(row(paused, 'Morfología'));
    const sheet = within(
      await screen.findByRole('region', { name: text.deck.label('Morfología') }, WAIT),
    );
    expect(sheet.getByText(states.some(1, 2), { exact: false })).toBeVisible();

    await user.click(
      within(paused).getByRole('button', { name: states.of('Morfología', states.names.paused) }),
    );
    await user.click(await screen.findByRole('menuitemcheckbox', { name: /^Sin prioridad/ }));
    await group('low');
    expect((await changes()).at(-1)).toEqual({ deckIds: [ids.embryology], state: 'low' });
    await user.click(
      within(await group('low')).getByRole('button', { name: text.decks.studyAllOf('Morfología') }),
    );
    expect(await screen.findByText(t.review.progress(1, 4), undefined, WAIT)).toBeVisible();
  });

  it('el filtro deja un solo estado y dice qué quiere decir si no hay ninguno', async () => {
    flags();
    const user = userEvent.setup();
    await open(async (api, student, ids) => {
      await changeDeckState(api, student, [ids.histology], 'low');
    });
    const filter = within(await screen.findByRole('group', { name: states.filter }, WAIT));
    await user.click(filter.getByRole('button', { name: states.plurals.low }));
    expect(row(await group('low'), 'Histología')).toBeVisible();
    expect(screen.queryByRole('region', { name: states.names.active })).toBeNull();
    await user.click(filter.getByRole('button', { name: states.plurals.paused }));
    expect(screen.getByText(states.none.paused)).toBeVisible();
    expect(screen.getByText(states.meaning.paused)).toBeVisible();
    await user.click(filter.getByRole('button', { name: states.all }));
    await user.click(
      within(await group('low')).getByRole('button', { name: states.help(states.names.low) }),
    );
    expect(
      await screen.findByRole('dialog', { name: states.help(states.names.low) }),
    ).toHaveTextContent(states.meaning.low);
  });

  it('con todos en pausa lo dice, y la hoja del mazo también lo activa', async () => {
    flags();
    const user = userEvent.setup();
    const { ids, changes } = await open(async (api, student, seeded) => {
      await changeDeckState(api, student, [seeded.histology, seeded.embryology], 'paused');
    });
    expect(await screen.findByRole('heading', { name: states.allPausedTitle }, WAIT)).toBeVisible();
    await user.click(row(await group('paused'), 'Histología'));
    const sheet = within(
      await screen.findByRole('region', { name: text.deck.label('Histología') }, WAIT),
    );
    expect(sheet.getByText(states.meaning.paused)).toBeVisible();
    await user.click(
      sheet.getByRole('button', { name: states.of('Histología', states.names.paused) }),
    );
    await user.click(await screen.findByRole('menuitemcheckbox', { name: /^Activo/ }));
    await today(2);
    expect((await changes()).at(-1)).toEqual({ deckIds: [ids.histology], state: 'active' });
    expect(
      await sheet.findByRole('button', { name: states.of('Histología', states.names.active) }),
    ).toHaveFocus();
  });
});
