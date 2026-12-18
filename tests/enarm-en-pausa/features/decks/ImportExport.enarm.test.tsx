// @vitest-environment jsdom
// Prueba del ENARM apartada de src/features/decks/ImportExport.test.tsx (D-152). A dónde lleva el candado de Subir mazos
// en Gratis, que es la suscripción del ENARM con su prueba gratis, y su vista previa con lo que trae. En pregrado el
// plan no decide. Subir mazos abre con un curso activo y su candado lleva a los cursos
import 'fake-indexeddb/auto';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { t } from '@/i18n/es-MX';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };

const holder = vi.hoisted(() => ({ configured: false }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => null,
  cloudConfigured: () => holder.configured,
  loadCloud: () => Promise.resolve(null),
}));

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  holder.configured = false;
  useCloud.setState({ state: { status: 'off' } });
});

describe('subir mazos en el plan Gratis', () => {
  // Apartada de src/features/decks/ImportExport.test.tsx al abrir Subir mazos con un curso activo en pregrado
  it('muestra la vista previa con su candado y lo que trae, sin elegir archivo', async () => {
    app = await renderApp(SCREENS.decks.path);
    const preview = await screen.findByRole('region', { name: t.freePlan.importDecks.title }, WAIT);
    for (const point of t.freePlan.importDecks.points) {
      expect(within(preview).getByText(point)).toBeVisible();
    }
    expect(within(preview).getByText(t.freePlan.importDecks.kept)).toBeVisible();
    expect(screen.queryByLabelText(t.importer.fileLabel)).toBeNull();
    expect(screen.queryByRole('heading', { name: t.importer.title })).toBeNull();
    // Exportar los mazos propios sigue abierto, porque son datos del alumno
    expect(await screen.findByRole('region', { name: t.exporter.title }, WAIT)).toBeVisible();
  });

  it('el candado lleva a la suscripción con Ver planes', async () => {
    app = await renderApp(SCREENS.decks.path);
    const region = await screen.findByRole('region', { name: t.freePlan.importDecks.title }, WAIT);
    expect(
      await within(region).findByRole('link', { name: t.billing.featureSeePlans }, WAIT),
    ).toHaveAttribute('href', SCREENS.subscription.path);
    expect(within(region).queryByText(t.freePlan.soon)).toBeNull();
  });

  it('con la cuenta conectada y la prueba disponible ofrece la prueba gratis', async () => {
    holder.configured = true;
    useCloud.setState({
      state: {
        status: 'linked',
        identity: { authId: 'cuenta', email: 'ana@ejemplo.mx', role: 'student', alias: 'Ana' },
      },
    });
    // Gratis como lo refleja my_plan, que dice que todavía le toca la prueba (B10)
    app = await renderApp(SCREENS.decks.path, {
      seed: async (api, user) => {
        await api.repos.subscriptions.put({
          userId: user.id,
          plan: 'free',
          status: 'none',
          isSimulated: false,
          trialAvailable: true,
          updatedAt: new Date().toISOString(),
        });
      },
    });
    const region = await screen.findByRole('region', { name: t.freePlan.importDecks.title }, WAIT);
    expect(
      await within(region).findByRole('link', { name: t.billing.freeTrialCta }, WAIT),
    ).toHaveAttribute('href', `${SCREENS.subscription.path}?plan=mensual`);
  });
});
