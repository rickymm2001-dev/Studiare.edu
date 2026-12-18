// @vitest-environment jsdom
// Buscar tarjetas en pregrado sin curso activo. Mismo criterio que Mazos y que el candado de Repasar. Se busca y se ve
// cada tarjeta, con el aviso que lleva a los cursos. Editar, suspender, reiniciar y las acciones por lote no se ofrecen
import 'fake-indexeddb/auto';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { usePlanCheck } from '@/app/planCheck';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { fakeRpc } from '@/data/testing/bankCloud';
import { subscribe } from '@/data/testing/fixtures';
import { createManualDeck, saveManualNote } from '@/data/usecases/manualDecks';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { DESKTOP_QUERY } from '@/ui/hooks/use-media-query';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };
const text = t.cardSearch;
const lock = contentLaneText.toolsLock;

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

let app: RenderedApp | undefined;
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

async function openSearch(access: unknown[] | null) {
  if (access !== null) {
    holder.cloud = fakeRpc({ my_access: () => access });
    useCloud.setState({
      state: {
        status: 'linked',
        identity: { authId: 'cuenta', email: 'ana@ejemplo.mx', role: 'student', alias: 'Ana' },
      },
    });
    // El plan de la nube ya se revisó para esta cuenta, así la pantalla no se queda esperándolo
    usePlanCheck.setState({ checkedFor: 'cuenta' });
  }
  app = await renderApp(SCREENS.explore.path, {
    seed: async (api, student) => {
      await subscribe(api, student);
      const deck = await createManualDeck(api, student, { name: 'Mi mazo de histología' });
      await saveManualNote(api, student, {
        deckId: deck.id,
        draft: { kind: 'basic', front: 'Epitelio del intestino', back: 'Cilíndrico simple' },
      });
    },
  });
}

describe.runIf(isPregradoBuild())('Buscar tarjetas en pregrado sin curso activo', () => {
  it('queda en consulta. Se busca y se ve la tarjeta, sin editar, suspender, reiniciar ni acciones por lote', async () => {
    asDesktop();
    const user = userEvent.setup();
    await openSearch([]);
    const notice = within(
      await screen.findByRole('region', { name: lock.readOnly.buscar.title }, WAIT),
    );
    expect(notice.getByText(lock.readOnly.buscar.body)).toBeVisible();
    expect(notice.getByRole('link', { name: lock.goToStore })).toHaveAttribute('href', '/cursos');

    // La tarjeta se encuentra y se abre
    await user.click(await screen.findByRole('button', { name: 'Epitelio del intestino' }, WAIT));
    const panel = within(await screen.findByRole('region', { name: text.panel.label }));
    expect(panel.getByText('Cilíndrico simple')).toBeVisible();
    expect(panel.queryByRole('button', { name: text.panel.edit })).toBeNull();
    expect(panel.queryByRole('button', { name: text.panel.suspend })).toBeNull();
    expect(panel.queryByRole('button', { name: text.panel.reset })).toBeNull();

    // Seleccionar no ofrece nada que cambie tarjetas
    await user.click(
      screen.getByRole('checkbox', { name: text.selectRow('Epitelio del intestino') }),
    );
    expect(screen.queryByRole('region', { name: text.actions.title })).toBeNull();
  });

  it('sin servidor configurado sigue abierto, con editar y suspender', async () => {
    asDesktop();
    const user = userEvent.setup();
    await openSearch(null);
    await user.click(await screen.findByRole('button', { name: 'Epitelio del intestino' }, WAIT));
    const panel = within(await screen.findByRole('region', { name: text.panel.label }));
    expect(await panel.findByRole('button', { name: text.panel.edit }, WAIT)).toBeVisible();
    expect(panel.getByRole('button', { name: text.panel.suspend })).toBeVisible();
    expect(screen.queryByRole('region', { name: lock.readOnly.buscar.title })).toBeNull();
  });

  it('los avisos de consulta van sin dos puntos y llevan la misma salida que el candado', () => {
    for (const copy of Object.values(lock.readOnly)) {
      expect(copy.title).not.toMatch(/[:!¡]/);
      expect(copy.body).not.toMatch(/[:!¡]/);
      expect(copy.body).toMatch(/Nada de lo que ya tienes se borra/);
    }
    expect(contentLaneText.paths.store).toBe('/cursos');
  });
});
