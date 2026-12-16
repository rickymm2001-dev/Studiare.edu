// @vitest-environment jsdom
// Inicio con sesión en pregrado, montado en la app completa y sin cuenta de la nube. Es el tablero del alumno, con
// un solo h1, y funciona sin nube. En la construcción del ENARM esta prueba no corre, porque su Inicio es otro
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import { homeStudentLaneText } from '@/i18n/lanes/homeStudent';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';

const text = homeStudentLaneText;

/** jsdom no trae ResizeObserver y las gráficas lo piden */
class NoResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

let app: RenderedApp | undefined;
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  usePreferences.setState(DEFAULT_PREFERENCES);
});

describe.runIf(isPregradoBuild())('Inicio del alumno de pregrado', () => {
  it('sin cuenta de la nube muestra el tablero en su orden, con un solo h1 y sin errores', async () => {
    app = await renderApp('/');
    await screen.findByRole('heading', { level: 2, name: text.review.title });
    await waitFor(() => {
      expect(screen.getByText(text.continue.emptyTitle)).toBeVisible();
    });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const titles = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(titles.slice(0, 5)).toEqual([
      text.indicators.title,
      text.continue.title,
      text.review.title,
      text.focus.title,
      text.tools.title,
    ]);
    expect(screen.getByRole('button', { name: text.panels.courses.title })).toBeVisible();
    // Sin sesión de la nube no hay catálogo que ofrecer ni error que mostrar
    expect(screen.queryByRole('button', { name: text.recommended.title })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    const review = screen.getByRole('region', { name: text.review.title });
    expect(within(review).getByRole('link', { name: /repaso|tarjetas/i })).toHaveAttribute(
      'href',
      '/repasar',
    );
  }, 30_000);
});
