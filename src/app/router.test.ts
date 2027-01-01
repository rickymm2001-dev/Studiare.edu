// Qué pantalla abre /repasar. La elige el cargador de la ruta con la bandera studyHub, sin una pantalla intermedia que
// enseñe otra carga
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as FeatureFlags from '@/config/featureFlags';
import { ReviewScreen } from '@/features/review/ReviewScreen';
import { StudyHubScreen } from '@/features/review/hub/StudyHubScreen';
import { routes } from './router';
import { screenPath } from './screens';

const flags = vi.hoisted(() => ({ studyHub: false }));
vi.mock('@/config/featureFlags', async (original) => {
  const actual = await original<typeof FeatureFlags>();
  return {
    ...actual,
    isFeatureEnabled: (...args: Parameters<typeof actual.isFeatureEnabled>) =>
      args[0] === 'studyHub' ? flags.studyHub : actual.isFeatureEnabled(...args),
  };
});

const loadReview = async () => {
  const route = routes[0]?.children?.find((child) => child.path === screenPath('review'));
  return (await (route?.lazy as () => Promise<{ Component: unknown }>)()).Component;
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
