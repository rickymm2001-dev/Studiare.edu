// Qué pantalla abre /repasar. La elige el cargador de la ruta con la bandera studyHub, sin una pantalla intermedia que
// enseñe otra carga
import type { LoaderFunctionArgs } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as FeatureFlags from '@/config/featureFlags';
import { ReviewScreen } from '@/features/review/ReviewScreen';
import { searchFromParams } from '@/features/review/hub/hubSearch';
import { StudyHubScreen } from '@/features/review/hub/StudyHubScreen';
import { routes } from './router';
import { screenPath, type ScreenKey } from './screens';

const flags = vi.hoisted(() => ({ studyHub: false }));
vi.mock('@/config/featureFlags', async (original) => {
  const actual = await original<typeof FeatureFlags>();
  return {
    ...actual,
    isFeatureEnabled: (...args: Parameters<typeof actual.isFeatureEnabled>) =>
      args[0] === 'studyHub' ? flags.studyHub : actual.isFeatureEnabled(...args),
  };
});

interface Loaded {
  Component?: unknown;
  loader?: (args: LoaderFunctionArgs) => Response;
}
const load = (key: ScreenKey) => {
  const route = routes[0]?.children?.find((child) => child.path === screenPath(key));
  return (route?.lazy as () => Promise<Loaded>)();
};
const loadReview = async () => (await load('review')).Component;

/** A dónde manda una dirección, con la bandera prendida */
const redirectOf = async (key: ScreenKey, search = '') => {
  const { loader } = await load(key);
  const request = new Request(`https://app.test${screenPath(key)}${search}`);
  const response = loader?.({ request } as LoaderFunctionArgs);
  // Reemplaza la entrada del historial, para que Atrás no regrese a la dirección vieja
  expect(response?.headers.get('X-Remix-Replace')).toBe('true');
  return new URL(response?.headers.get('Location') ?? '', 'https://app.test');
};

afterEach(() => {
  flags.studyHub = false;
});

describe('la pantalla de Repasar', () => {
  it('con studyHub apagada es la de hoy, sin nada en medio', async () => {
    expect(await loadReview()).toBe(ReviewScreen);
  }, 30_000);

  it('con studyHub prendida es la de Repasar y Mazos juntos', async () => {
    flags.studyHub = true;
    expect(await loadReview()).toBe(StudyHubScreen);
  }, 30_000);
});

describe('Mazos y Buscar tarjetas con la pantalla unida', () => {
  it('con studyHub apagada siguen siendo sus pantallas', async () => {
    await loadReview();
    for (const key of ['decks', 'explore'] as const) {
      const route = await load(key);
      expect(route.Component).toBeTypeOf('function');
      expect(route.loader).toBeUndefined();
    }
  }, 30_000);

  it('con studyHub prendida Mazos lleva a Repasar', async () => {
    flags.studyHub = true;
    await loadReview();
    const to = await redirectOf('decks');
    expect(`${to.pathname}${to.search}`).toBe(screenPath('review'));
  }, 30_000);

  it('Buscar tarjetas llega con la búsqueda abierta y con lo que traía la dirección', async () => {
    flags.studyHub = true;
    await loadReview();
    const plain = await redirectOf('explore');
    expect(plain.pathname).toBe(screenPath('review'));
    expect(searchFromParams(plain.searchParams).open).toBe(true);
    const to = await redirectOf('explore', '?q=nervio%20vago&estado=sanguijuelas&mazo=anatomia');
    const { open, view } = searchFromParams(to.searchParams);
    expect(open).toBe(true);
    expect(view).toMatchObject({ text: 'nervio vago', leech: true, deckId: 'anatomia' });
  }, 30_000);

  it('si la bandera llega con la app abierta, Mazos sigue mientras Repasar sea la de antes', async () => {
    await loadReview();
    flags.studyHub = true;
    expect((await load('decks')).loader).toBeUndefined();
  }, 30_000);
});
