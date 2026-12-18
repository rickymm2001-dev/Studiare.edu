// @vitest-environment jsdom
// Cada paso del recorrido de pregrado navega a una pantalla que tiene que marcar su encabezado con data-tour-screen.
// Sin esa marca el paso espera 3 segundos antes de mostrarse. Aquí se abre la app completa en la ruta de cada paso y
// se mira que la marca esté. Mis cursos pinta su propio encabezado y no la traía
import 'fake-indexeddb/auto';
import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { PREGRADO_TOUR_STEPS } from './steps';
import { probeStep } from './stepTarget';
import { pathOfStep, screenOf } from './tourMachine';

vi.setConfig({ testTimeout: 30_000 });

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

describe.runIf(isPregradoBuild())('las pantallas del recorrido de pregrado', () => {
  it.each(PREGRADO_TOUR_STEPS.map((step) => [step, pathOfStep(step)] as const))(
    'el paso %s encuentra el encabezado de su pantalla en %s',
    async (step, path) => {
      app = await renderApp(path);
      await waitFor(
        () => {
          expect(probeStep(step, 'rail', 'student').screenReady).toBe(true);
        },
        { timeout: 15_000 },
      );
      const header = document.querySelector(`[data-tour-screen="${screenOf(step)}"]`);
      expect(header?.querySelector('h1')).not.toBeNull();
    },
  );
});
