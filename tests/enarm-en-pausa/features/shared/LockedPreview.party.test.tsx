// @vitest-environment jsdom
// Prueba del ENARM apartada de src/features/shared/LockedPreview.test.tsx (D-152)
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import {
  resetAnalytics,
  setAnalyticsConsent,
  setAnalyticsSink,
  type AnalyticsRecord,
} from '@/data/analytics/catalog';
import { t } from '@/i18n/es-MX';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  resetAnalytics();
});

function watch(consent: boolean | null) {
  const seen: AnalyticsRecord[] = [];
  setAnalyticsSink((record) => seen.push(record));
  setAnalyticsConsent(consent);
  return seen;
}

describe('paywall_viewed', () => {
  it('Party en Gratis mide el candado de Party', async () => {
    const seen = watch(true);
    app = await renderApp(SCREENS.party.path);
    await screen.findByText(t.freePlan.party.title, {}, WAIT);
    await waitFor(() => {
      expect(seen.map((record) => record.properties)).toContainEqual({ feature: 'party' });
    }, WAIT);
  });
});
