// @vitest-environment jsdom
// La encuesta de los primeros días es del ENARM. En pregrado no sale la franja ni la línea en Privacidad, y su dirección
// lleva a Inicio, aunque el servidor diga que al alumno le toca. Lo que sí hace en el ENARM se prueba en
// tests/enarm-en-pausa
import 'fake-indexeddb/auto';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { SurveyNoticeLauncher } from '@/app/layout/SurveyNoticeLauncher';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { t } from '@/i18n/es-MX';
import { surveyTexts } from '@/i18n/survey';
import { resetShown } from './surveyState';
import { forgetSurveyStatus } from './surveyStatus';
import {
  createFakeSurveyState,
  fakeSurveyCloud,
  type FakeSurveyState,
} from './testing/fakeSurveyCloud';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

let app: RenderedApp | undefined;
let server: FakeSurveyState;
const statusCalls = () => server.calls.filter((call) => call[1] === 'my_survey_status').length;

beforeEach(() => {
  localStorage.clear();
  forgetSurveyStatus();
  resetShown();
  server = createFakeSurveyState();
  holder.cloud = fakeSurveyCloud(server);
  useCloud.getState().set({
    status: 'linked',
    identity: { authId: 'ana', email: 'ana@x.mx', role: 'student', alias: null },
  });
});

afterEach(async () => {
  cleanup();
  if (app) await resetApp(app.api);
  app = undefined;
  useCloud.getState().set({ status: 'off' });
  holder.cloud = null;
});

describe.runIf(isPregradoBuild())('la encuesta del ENARM en pregrado', () => {
  it('la franja no sale en Inicio ni le pregunta al servidor', async () => {
    render(
      <MemoryRouter initialEntries={[SCREENS.home.path]}>
        <SurveyNoticeLauncher />
      </MemoryRouter>,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('region', { name: surveyTexts.notice.region })).toBeNull();
    expect(statusCalls()).toBe(0);
  });

  it('Privacidad no tiene la línea de la encuesta ni le pregunta al servidor', async () => {
    app = await renderApp(`${SCREENS.settings.path}#privacidad`);
    await screen.findByRole('region', { name: t.settings.privacy.consentsTitle }, WAIT);
    expect(screen.queryByRole('region', { name: surveyTexts.privacyLine.title })).toBeNull();
    expect(statusCalls()).toBe(0);
  });

  it('su dirección lleva a Inicio, sin el formulario', async () => {
    app = await renderApp(SCREENS.survey.path);
    await waitFor(() => {
      expect(app?.router.state.location.pathname).toBe(SCREENS.home.path);
    }, WAIT);
    expect(screen.queryByRole('heading', { name: surveyTexts.title })).toBeNull();
    expect(statusCalls()).toBe(0);
  });
});
