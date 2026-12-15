// @vitest-environment jsdom
// Prueba del ENARM apartada de src/features/review/TodayPlanCard.test.tsx (D-152). El plan de hoy con las preguntas del
// simulador y el enlace a poner los minutos del plan por semanas. En pregrado el plan es solo de tarjetas
import 'fake-indexeddb/auto';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { seedOverdueCards } from '@/data/testing/seedCards';
import { t } from '@/i18n/es-MX';
import { reviewPlanText } from '@/i18n/reviewPlan';

vi.setConfig({ testTimeout: 60_000 });

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

const WAIT = { timeout: 15_000 };
/** El principio del aviso de que no caben, sin sus cifras */
const OVER = /^Tu trabajo de tarjetas de hoy pide/;

/** La tarjeta del plan de hoy de Repasar */
const planCard = () => screen.findByRole('region', { name: t.widgets.plan.title }, WAIT);

describe('plan de hoy en Repasar', () => {
  it('muestra las tres cifras y sin minutos declarados dice calibrando y manda a ponerlos', async () => {
    app = await renderApp(SCREENS.review.path, {
      user: { dailyMinutes: null },
      // Sin mazos Repasar muestra su estado vacío, y el plan va con la pantalla de empezar
      seed: async (api, user) => {
        await seedOverdueCards(api, user, { overdue: 2, unseen: 2 });
      },
    });
    const card = await planCard();
    for (const name of Object.values(t.widgets.plan.rows)) {
      expect(within(card).getByText(name)).toBeInTheDocument();
    }
    expect(within(card).getByText(reviewPlanText.needsMinutes)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: reviewPlanText.goToMinutes })).toHaveAttribute(
      'href',
      SCREENS.progress.path,
    );
    expect(within(card).queryByText(OVER)).toBeNull();
  });
});
