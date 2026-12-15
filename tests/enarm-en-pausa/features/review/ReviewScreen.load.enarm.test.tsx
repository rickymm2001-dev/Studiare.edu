// @vitest-environment jsdom
// Pruebas del ENARM apartadas de src/features/review/ReviewScreen.load.test.tsx (D-152). La sugerencia de tarjetas nuevas,
// que manda a Progreso a poner los minutos del plan por semanas, y a dónde lleva el aviso de una
// función cerrada en el plan, que es la suscripción del ENARM. En pregrado dice que los planes llegan pronto
import 'fake-indexeddb/auto';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { PLANS } from '@/config/billing';
import { DataProvider } from '@/data/DataProvider';
import { seedOverdueCards } from '@/data/testing/seedCards';
import { FeatureGate } from '@/features/shared/FeatureGate';
import { t } from '@/i18n/es-MX';

vi.setConfig({ testTimeout: 60_000 });

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

/** Abre Ajustes del repaso, que trae los límites, el perfil guía y la sugerencia de nuevas */
async function openSettings(typing: ReturnType<typeof userEvent.setup>) {
  await typing.click(
    await screen.findByRole(
      'button',
      { name: t.settingsPage.reviewSettings.open },
      { timeout: 15_000 },
    ),
  );
  return screen.findByRole('dialog', { name: t.settingsPage.reviewSettings.title });
}

describe('banderas de acceso por función', () => {
  it('una función cerrada en el plan muestra el aviso con el enlace a los planes', async () => {
    const closed = {
      ...PLANS,
      free: { ...PLANS.free, features: { ...PLANS.free.features, overdueTools: false } },
    };
    render(
      <DataProvider kind="real">
        <MemoryRouter>
          <FeatureGate userId="usuario-sin-plan" feature="overdueTools" plans={closed}>
            <p>Herramientas</p>
          </FeatureGate>
          <FeatureGate userId="usuario-sin-plan" feature="explore" plans={closed}>
            <p>Explorar abierto</p>
          </FeatureGate>
        </MemoryRouter>
      </DataProvider>,
    );
    expect(
      await screen.findByText(t.billing.featureLocked(t.billing.featureNames.overdueTools)),
    ).toBeInTheDocument();
    expect(screen.queryByText('Herramientas')).not.toBeInTheDocument();
    // Cada FeatureGate lee el plan por su cuenta, así que la segunda puede tardar un poco más
    expect(await screen.findByText('Explorar abierto')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.billing.featureSeePlans })).toHaveAttribute(
      'href',
      SCREENS.subscription.path,
    );
  });
});

describe('cuántas tarjetas nuevas al día', () => {
  it('sin minutos de estudio pide ponerlos en Progreso, donde quedó lo que servía de Plan', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      user: { dailyMinutes: null },
      seed: async (api, user) => {
        await seedOverdueCards(api, user, { overdue: 2, unseen: 3 });
      },
    });
    const dialog = await openSettings(typing);
    const section = await within(dialog).findByRole('region', {
      name: t.dailyLoad.suggestionTitle,
    });
    await typing.click(within(section).getByRole('button', { name: t.dailyLoad.calculate }));
    expect(await within(section).findByText(t.dailyLoad.needsMinutes)).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: t.dailyLoad.goToPlan })).toHaveAttribute(
      'href',
      SCREENS.progress.path,
    );
  });
});
