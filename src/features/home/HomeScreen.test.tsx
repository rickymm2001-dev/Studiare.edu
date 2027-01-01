// @vitest-environment jsdom
// Inicio con sesión en pregrado, montado en la app completa y sin cuenta de la nube. Es el tablero del alumno, con
// un solo h1, y funciona sin nube. En la construcción del ENARM esta prueba no corre, porque su Inicio es otro
import 'fake-indexeddb/auto';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import { usePomodoroTimer } from '@/features/pomodoro/timer';
import { t } from '@/i18n/es-MX';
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
    await screen.findByRole('heading', { level: 2, name: text.study.title });
    await waitFor(() => {
      expect(screen.getByText(text.classes.emptyTitle)).toBeVisible();
    });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([text.classes.emptyTitle, text.study.title, text.dates.title]);
    // Sin sesión de la nube no hay error que mostrar
    expect(screen.queryByRole('alert')).toBeNull();
    const study = within(screen.getByRole('region', { name: text.study.title }));
    expect(study.getByRole('link', { name: text.study.review.start })).toHaveAttribute(
      'href',
      '/repasar',
    );
    // El Pomodoro solo sale mientras hay uno andando. Se arranca en Repasar y en la clase
    expect(screen.queryByText(text.focus.title)).toBeNull();
  }, 30_000);

  it('con un Pomodoro andando salen sus controles, y Personalizar conserva su nombre', async () => {
    app = await renderApp('/');
    await screen.findByRole('heading', { level: 2, name: text.study.title });
    expect(screen.getByRole('link', { name: t.home.customize })).toBeInTheDocument();
    const userId = app.user.id;
    act(() => {
      usePomodoroTimer.setState({ status: 'running', userId });
    });
    expect(await screen.findByText(text.focus.title)).toBeVisible();
    act(() => {
      usePomodoroTimer.setState({ status: 'idle', userId: null });
    });
  }, 30_000);
});
