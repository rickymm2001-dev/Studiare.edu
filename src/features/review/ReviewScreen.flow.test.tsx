// @vitest-environment jsdom
// El recorrido completo de Repasar con su diseño nuevo. El resumen antes de empezar, calificar con el teclado con sus
// avisos para el lector de pantalla, el cierre con su siguiente paso y los estados sin tarjetas o sin nada para hoy
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import type * as CreateEventModule from '@/data/events/createEvent';
import { UserSettingsSchema } from '@/data/schemas/people';
import { seedManualCards, seedOverdueCards } from '@/data/testing/seedCards';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';

vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));
// Deja fallar una sola vez el guardado de una calificación, como con el navegador sin espacio
const failure = vi.hoisted(() => ({ next: false }));
vi.mock('@/data/events/createEvent', async (original) => {
  const actual = await original<typeof CreateEventModule>();
  return {
    ...actual,
    createEvent: ((...args: Parameters<typeof actual.createEvent>) => {
      if (failure.next && args[0] === 'card_reviewed') {
        failure.next = false;
        throw new Error('sin espacio');
      }
      return actual.createEvent(...args);
    }) as typeof actual.createEvent,
  };
});
vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 20_000 };

let app: RenderedApp | undefined;
afterEach(async () => {
  failure.next = false;
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

const withCards = (count: number) => ({
  seed: async (api: RenderedApp['api'], user: RenderedApp['user']) => {
    await seedManualCards(api, user, { count, suspended: 0 });
  },
});

async function start(typing: ReturnType<typeof userEvent.setup>, count: number) {
  await typing.click(await screen.findByRole('button', { name: t.reviewSetup.start(count) }, WAIT));
  await screen.findByRole('button', { name: t.review.show });
}

describe('antes de empezar', () => {
  it('dice cuántas tocan, de qué tipo son y cuánto toma con tiempos de referencia', async () => {
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedOverdueCards(api, user, { overdue: 2, unseen: 4 });
      },
    });
    const summary = await screen.findByRole('region', { name: t.reviewSetup.countersLabel }, WAIT);
    expect(
      within(summary).getByRole('heading', { name: reviewStudyText.hero.today(6) }),
    ).toBeVisible();
    const amounts = within(summary)
      .getAllByRole('listitem')
      .map((item) => item.querySelector('strong')?.textContent);
    expect(amounts).toEqual(['4', '0', '2']);
    // 2 repasos de 10 s y 4 nuevas de 30 s. Sin ritmo propio lo dice
    expect(within(summary).getByText(reviewStudyText.hero.minutes(140 / 60))).toBeVisible();
    expect(
      within(summary).getByText(reviewStudyText.hero.reference, { exact: false }),
    ).toBeVisible();
    // Un solo botón dentro del resumen
    expect(within(summary).getAllByRole('button')).toHaveLength(1);
  });

  it('cambiar la forma de repasar cambia el resumen y dice cuál está elegida', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      seed: async (api, user) => {
        await seedOverdueCards(api, user, { overdue: 2, unseen: 4 });
      },
    });
    const due = await screen.findByRole('button', { name: t.reviewSetup.modes.due }, WAIT);
    expect(due).toHaveAccessibleDescription(reviewStudyText.modes.due);
    await typing.click(due);
    expect(due).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: t.reviewSetup.start(2) })).toBeVisible();
  });

  it('sin nada para hoy lo dice y ofrece estudiar un mazo completo', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, {
      ...withCards(3),
      user: { settings: UserSettingsSchema.parse({ newCardsPerDay: 0 }) },
    });
    expect(await screen.findByText(reviewStudyText.hero.clearTitle, undefined, WAIT)).toBeVisible();
    expect(screen.queryByRole('button', { name: t.reviewSetup.start(0) })).toBeNull();
    await typing.click(screen.getByRole('button', { name: reviewStudyText.hero.studyMore }));
    expect(screen.getByRole('button', { name: t.reviewSetup.start(3) })).toBeVisible();
  });

  it('sin tarjetas lleva a Apuntes o a Mazos y explica el repaso en tres pasos', async () => {
    app = await renderApp(SCREENS.review.path);
    expect(await screen.findByText(t.review.noCardsTitle, undefined, WAIT)).toBeVisible();
    expect(screen.getByRole('link', { name: reviewStudyText.empty.decks })).toHaveAttribute(
      'href',
      SCREENS.decks.path,
    );
    const how = screen.getByRole('region', { name: reviewStudyText.how.title });
    expect(within(how).getAllByRole('listitem')).toHaveLength(3);
  });
});

describe('durante la sesión y al terminar', () => {
  it('con el teclado voltea y califica, avisa cada paso y lleva el foco a la respuesta', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, withCards(2));
    await start(typing, 2);
    expect(screen.getByRole('group', { name: reviewStudyText.session.question })).toHaveFocus();
    await typing.keyboard(' ');
    expect(await screen.findByText(reviewStudyText.session.revealed)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: t.review.answer })).toHaveFocus();
    const buttons = within(screen.getByRole('group', { name: t.review.rateQuestion })).getAllByRole(
      'button',
    );
    expect(buttons.map((button) => button.getAttribute('aria-keyshortcuts'))).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
    await typing.keyboard('4');
    expect(await screen.findByText(/^Calificaste Fácil\. La verás en \d+/)).toBeInTheDocument();
    expect(screen.getByText(t.review.progress(2, 2))).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('group', { name: reviewStudyText.session.question })).toHaveFocus();
    });
  });

  it('el cierre dice cómo calificaste, cuánto tardaste y calibra lo de mañana', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, withCards(2));
    await start(typing, 2);
    // Falla la primera, que vuelve al final, y recuerda las otras dos veces
    for (const key of ['1', '3', '2']) {
      await typing.keyboard(' ');
      await screen.findByRole('group', { name: t.review.answer });
      await typing.keyboard(key);
      await waitFor(() => {
        expect(screen.queryByRole('group', { name: t.review.answer })).toBeNull();
      });
    }
    expect(
      await screen.findByRole('heading', { level: 1, name: t.review.doneTitle }),
    ).toBeVisible();
    const summary = screen.getByRole('main');
    // El foco pasa al resultado, porque el botón que terminó la sesión ya no está
    expect(
      within(summary).getByRole('heading', { level: 2, name: t.b7.focusMode.reviewDone(3) }),
    ).toHaveFocus();
    expect(within(summary).getByText(reviewStudyText.summary.recalled(2, 3))).toBeVisible();
    const chart = within(summary).getByRole('region', { name: reviewStudyText.summary.chart });
    expect(
      within(chart)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('strong')?.textContent),
    ).toEqual(['1', '1', '1', '0']);
    expect(within(summary).getByText(reviewStudyText.summary.timeValue(0))).toBeVisible();
    expect(
      await within(summary).findByText(
        t.states.calibrating.progress(2, 10, reviewStudyText.summary.calibratingUnit),
        { exact: false },
      ),
    ).toBeVisible();
    // Ya no queda nada, así que el siguiente paso es volver a Estudio o ir al inicio
    expect(
      within(summary).getByRole('link', { name: reviewStudyText.summary.backToStudy }),
    ).toHaveAttribute('href', SCREENS.review.path);
    expect(
      within(summary).queryByRole('button', { name: reviewStudyText.summary.keepGoing }),
    ).toBeNull();
    expect(within(summary).getByRole('link', { name: t.onboarding.goHome })).toBeVisible();
  });

  it('si terminas antes, dice cuántas quedaron y sigue con ellas sin volver a elegir', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, withCards(3));
    await start(typing, 3);
    await typing.keyboard(' ');
    await screen.findByRole('group', { name: t.review.answer });
    await typing.keyboard('4');
    await screen.findByText(t.review.progress(2, 3));
    await typing.click(screen.getByRole('button', { name: t.review.finish }));
    expect(await screen.findByText(reviewStudyText.summary.left(2))).toBeVisible();
    await typing.click(screen.getByRole('button', { name: reviewStudyText.summary.keepGoing }));
    expect(await screen.findByText(t.review.progress(1, 2), undefined, WAIT)).toBeVisible();
    expect(screen.getByRole('button', { name: t.review.show })).toBeVisible();
  });

  it('si no se pudo guardar la calificación lo avisa y la tarjeta sigue ahí', async () => {
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.review.path, withCards(1));
    await start(typing, 1);
    await typing.keyboard(' ');
    await screen.findByRole('group', { name: t.review.answer });
    failure.next = true;
    await typing.keyboard('3');
    expect(await screen.findByRole('alert')).toHaveTextContent(reviewStudyText.session.saveFailed);
    expect(screen.getByRole('group', { name: t.review.answer })).toBeVisible();
    // El segundo intento sí se guarda
    await typing.keyboard('3');
    expect(await screen.findByText(t.review.doneTitle)).toBeVisible();
    const events = await app.api.repos.events.query({ userId: app.user.id });
    expect(events.filter((event) => event.type === 'card_reviewed')).toHaveLength(1);
  });
});
