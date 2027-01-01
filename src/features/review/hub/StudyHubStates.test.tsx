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

/** Pone los dos mazos dentro de Morfología, con Embriología en pausa. Así el curso sale en dos grupos */
const mixedCourse: Seed = async (api, user, ids) => {
  const course = await api.repos.decks.get(ids.histology);
  if (!course) throw new Error('Falta el mazo');
  const parentId = newId();
  await api.repos.decks.put({ ...course, id: parentId, name: 'Morfología' });
  for (const id of [ids.histology, ids.embryology]) {
    const deck = await api.repos.decks.get(id);
    if (deck) await api.repos.decks.put({ ...deck, parentId });
  }
  await changeDeckState(api, user, [ids.embryology], 'paused');
};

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
    const { ids, changes } = await open(mixedCourse);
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
    // Repasar desde la hoja sí trae lo de todo el curso, y lo dice
    expect(sheet.getByText(states.whole)).toBeVisible();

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

  it('un curso en dos grupos se marca y se cierra solo en el que se tocó', async () => {
    flags();
    const user = userEvent.setup();
    await open(mixedCourse);
    const active = await group('active');
    const paused = await group('paused');
    await user.click(row(paused, 'Morfología'));
    await screen.findByRole('region', { name: text.deck.label('Morfología') }, WAIT);
    expect(row(paused, 'Morfología')).toHaveAttribute('aria-pressed', 'true');
    expect(row(active, 'Morfología')).toHaveAttribute('aria-pressed', 'false');

    await user.click(
      within(paused).getByRole('button', { name: text.decks.collapse('Morfología') }),
    );
    expect(within(paused).queryByRole('button', { name: /^Embriología/ })).toBeNull();
    expect(row(active, 'Histología')).toBeVisible();

    // Cerrado como estaba pasa a su grupo nuevo, y la marca se va con él
    await user.click(
      within(paused).getByRole('button', { name: states.of('Morfología', states.names.paused) }),
    );
    await user.click(await screen.findByRole('menuitemcheckbox', { name: /^Sin prioridad/ }));
    const low = await group('low');
    await waitFor(() => {
      expect(row(low, 'Morfología')).toHaveAttribute('aria-pressed', 'true');
    });
    expect(within(low).queryByRole('button', { name: /^Embriología/ })).toBeNull();
    expect(row(active, 'Morfología')).toHaveAttribute('aria-pressed', 'false');
  });

  it('el estado también se cambia desde el menú de los tres puntos, para cuando su botón no cabe', async () => {
    flags();
    const user = userEvent.setup();
    const { ids, changes } = await open();
    await user.click(
      within(await group('active')).getByRole('button', { name: text.decks.more('Histología') }),
    );
    const options = within(await screen.findByRole('group', { name: states.menu }));
    expect(options.getByRole('menuitemcheckbox', { name: states.names.active })).toBeChecked();
    await user.click(options.getByRole('menuitemcheckbox', { name: states.names.maintenance }));
    expect(row(await group('maintenance'), 'Histología')).toBeVisible();
    expect(await changes()).toEqual([{ deckIds: [ids.histology], state: 'maintenance' }]);
  });

  it('si unos están en pausa y otros en mantenimiento solo tienen nuevas, no dice que vuelvas mañana', async () => {
    flags();
    await open(async (api, student, ids) => {
      await changeDeckState(api, student, [ids.histology], 'maintenance');
      await changeDeckState(api, student, [ids.embryology], 'paused');
    });
    expect(
      await screen.findByRole('heading', { name: states.held.mixed.title }, WAIT),
    ).toBeVisible();
    expect(screen.queryByText(text.today.clearTitle)).toBeNull();
  });

  it('sin ninguno en pausa dice que están en mantenimiento y qué hacer para que lleguen las nuevas', async () => {
    flags();
    await open(async (api, student, ids) => {
      await changeDeckState(api, student, [ids.histology], 'maintenance');
      const deck = await api.repos.decks.get(ids.embryology);
      // Sin las vencidas solo queda la que nunca se ha visto
      if (deck) await api.repos.decks.put({ ...deck, deletedAt: new Date().toISOString() });
    });
    expect(
      await screen.findByRole('heading', { name: states.held.maintenance.title }, WAIT),
    ).toBeVisible();
    expect(screen.getByText(states.held.maintenance.body)).toBeVisible();
  });

  it('las que se olvidan seguido no cuentan las de un mazo en pausa, y lo dice', async () => {
    flags();
    await open(async (api, student, ids) => {
      const hard = async (deckId: string) => {
        const card = (await api.repos.cards.list()).find((item) => item.deckId === deckId);
        if (!card) throw new Error('Falta la tarjeta');
        const now = new Date();
        await api.recordEvent(
          createEvent(
            'card_reviewed',
            {
              cardId: card.id,
              deckId,
              source: 'card',
              rating: 'good',
              confidence: null,
              msToReveal: 3000,
              msToRate: 2000,
              stateBefore: null,
              stateAfter: {
                due: new Date(now.getTime() + 5 * 86_400_000).toISOString(),
                stability: 5,
                difficulty: 8,
                scheduledDays: 5,
                learningSteps: 0,
                reps: 20,
                lapses: 12,
                state: 'review',
                lastReview: now.toISOString(),
              },
            },
            { userId: student.id, tz: student.timeZone },
          ),
        );
      };
      await hard(ids.histology);
      await hard(ids.embryology);
      await changeDeckState(api, student, [ids.embryology], 'paused');
    });
    expect(await screen.findByText(text.today.hard(1, true), { exact: false }, WAIT)).toBeVisible();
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
    expect(
      await screen.findByRole('heading', { name: states.held.paused.title }, WAIT),
    ).toBeVisible();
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
