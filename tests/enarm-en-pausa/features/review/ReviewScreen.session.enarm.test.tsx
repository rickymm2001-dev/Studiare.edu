// @vitest-environment jsdom
// La sesión de repaso como se ve en el ENARM, dentro de la pantalla de Repasar. Lleva a un lado Esta sesión, el Pomodoro y
// las acciones, y arriba los contadores. La de pregrado tiene su propia pantalla (session/ReviewSessionScreen.test.tsx)
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { seedManualCards } from '@/data/testing/seedCards';
import { t } from '@/i18n/es-MX';

vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));
vi.setConfig({ testTimeout: 30_000 });

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

async function start(typing: ReturnType<typeof userEvent.setup>, count: number) {
  await typing.click(
    await screen.findByRole('button', { name: t.reviewSetup.start(count) }, { timeout: 10_000 }),
  );
  await screen.findByRole('button', { name: t.review.show }, { timeout: 10_000 });
}

const rating = (value: keyof typeof t.review.ratings) =>
  screen.getByRole('button', { name: new RegExp(`^${t.review.ratings[value]}`) });

describe('la sesión de repaso del ENARM', () => {
  it('se queda en la dirección de Repasar', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 1, suspended: 0 });
      },
    });
    await start(typing, 1);
    expect(app.router.state.location.pathname).toBe(SCREENS.review.path);
  });

  it('lleva el avance y Esta sesión con cifras reales que suben al calificar', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 3, suspended: 0 });
      },
    });
    await start(typing, 3);
    // En la sesión no hay pestañas que distraigan. Arriba va solo el avance con su barra
    expect(screen.queryByRole('navigation', { name: t.studyTabs.label })).toBeNull();
    expect(screen.getByText(t.review.progress(1, 3))).toBeVisible();
    const bar = screen.getByRole('progressbar', { name: t.review.progressLabel });
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '3');
    // El título de la pantalla sigue para el lector de pantalla, aunque no se vea
    expect(
      screen.getByRole('heading', { level: 1, name: t.screens.review.title }),
    ).toBeInTheDocument();

    const stats = screen.getByRole('region', { name: t.review.sessionStats.title });
    const cell = (label: string) =>
      within(stats).getByText(label).previousSibling as HTMLElement | null;
    expect(cell(t.review.sessionStats.done)).toHaveTextContent('0');

    // La respuesta sale con su título y los cuatro botones llevan nombre, tecla e intervalo
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    expect(screen.getByText(t.review.answer)).toBeVisible();
    expect(rating('again')).toHaveAccessibleName(/^Otra vez en \d/);
    expect(rating('good')).toHaveAccessibleName(/^Bien en \d/);
    await typing.click(rating('good'));

    expect(await screen.findByText(t.review.progress(2, 3))).toBeVisible();
    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(cell(t.review.sessionStats.done)).toHaveTextContent('1');
    expect(cell(t.review.sessionStats.good)).toHaveTextContent('1');
    expect(cell(t.review.sessionStats.again)).toHaveTextContent('0');

    // Otra vez cuenta en su celda y antes de seguir pregunta la causa, que se puede omitir
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    await typing.click(rating('again'));
    await waitFor(() => {
      expect(cell(t.review.sessionStats.done)).toHaveTextContent('2');
    });
    expect(cell(t.review.sessionStats.again)).toHaveTextContent('1');
    await typing.click(await screen.findByRole('button', { name: t.review.skipCause }));
    expect(await screen.findByRole('button', { name: t.review.show })).toBeVisible();
  });

  it('Editar esta tarjeta abre la tarjeta propia y al cerrar sigue en la misma', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 2, suspended: 0 });
      },
    });
    await start(typing, 2);
    const actions = await screen.findByRole('region', { name: t.review.actions.title });
    // No sale de un apunte, así que no ofrece abrirlo
    expect(within(actions).queryByRole('link', { name: t.review.actions.outline })).toBeNull();
    await typing.click(within(actions).getByRole('button', { name: t.review.actions.edit }));
    const dialog = await screen.findByRole('dialog');
    await typing.click(within(dialog).getByRole('button', { name: t.decks.editor.close }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // Se queda en la primera tarjeta, sin calificar nada
    expect(screen.getByText(t.review.progress(1, 2))).toBeVisible();
    expect(screen.getByText('Pregunta 1')).toBeVisible();
    const events = await app.api.repos.events.query({ userId: app.user.id });
    expect(events.some((event) => event.type === 'card_reviewed')).toBe(false);
  });

  it('la tarjeta del Pomodoro arranca, pausa y reinicia la fase sin salir del repaso', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 1, suspended: 0 });
      },
    });
    await start(typing, 1);
    const card = await screen.findByRole('group', { name: t.pomodoro.label });
    expect(within(card).getByText(t.pomodoro.ofFocus(25, 5))).toBeVisible();
    expect(within(card).getByRole('button', { name: t.pomodoro.reset })).toBeDisabled();
    await typing.click(within(card).getByRole('button', { name: t.pomodoro.start }));
    await typing.click(within(card).getByRole('button', { name: t.pomodoro.pause }));
    expect(within(card).getByRole('button', { name: t.pomodoro.resume })).toBeVisible();
    await typing.click(within(card).getByRole('button', { name: t.pomodoro.reset }));
    // Reiniciar vuelve la fase al principio sin arrancarla
    expect(within(card).getByRole('button', { name: t.pomodoro.start })).toBeVisible();
    expect(within(card).getByText(t.pomodoro.phases.focus)).toBeVisible();
    const events = await app.api.repos.events.query({ userId: app.user.id });
    expect(events.map((event) => event.type).filter((type) => type.startsWith('pomodoro'))).toEqual(
      ['pomodoro_started', 'pomodoro_interrupted'],
    );
    // El repaso sigue en su lugar
    expect(screen.getByRole('button', { name: t.review.show })).toBeVisible();
  });

  it('muestran Nuevas, Aprendizaje y Programadas y bajan al calificar', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 3, suspended: 0 });
      },
    });
    await typing.click(
      await screen.findByRole('button', { name: t.reviewSetup.start(3) }, { timeout: 10_000 }),
    );
    const list = await screen.findByRole('list', { name: t.review.counters.label });
    const numbers = () =>
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('strong')?.textContent);
    expect(numbers()).toEqual(['3', '0', '0']);
    // La tarjeta de ahora es nueva y por eso cuenta en Nuevas
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.getAttribute('aria-current')),
    ).toEqual(['true', null, null]);
    await typing.click(await screen.findByRole('button', { name: t.review.show }));
    await typing.click(
      screen.getByRole('button', { name: new RegExp(`^${t.review.ratings.good}`) }),
    );
    await waitFor(() => {
      expect(numbers()).toEqual(['2', '0', '0']);
    });
  });

  it('Configurar en la tarjeta del Pomodoro abre los ajustes en la parte del Pomodoro', async () => {
    const scrolled = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: scrolled,
      configurable: true,
      writable: true,
    });
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 1, suspended: 0 });
      },
    });
    await start(typing, 1);
    const card = await screen.findByRole('group', { name: t.pomodoro.label });
    await typing.click(within(card).getByRole('button', { name: t.pomodoro.settings }));
    const dialog = await screen.findByRole('dialog', {
      name: t.settingsPage.reviewSettings.title,
    });
    const pomodoro = within(dialog).getByRole('region', { name: t.settings.pomodoroTitle });
    await waitFor(() => {
      expect(scrolled.mock.contexts).toContain(pomodoro);
    });
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });
});
