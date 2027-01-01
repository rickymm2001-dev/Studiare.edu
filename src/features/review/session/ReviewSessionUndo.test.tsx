// @vitest-environment jsdom
// Deshacer la última calificación de la sesión, con la bandera reviewEventsV2 prendida y apagada. Deshacer solo agrega un
// evento, y la sesión sigue como si esa calificación no se hubiera puesto
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import type { AppEvent, EventOf } from '@/data/schemas/events';
import { seedManualCards } from '@/data/testing/seedCards';
import { effectiveEvents } from '@/engines/reviewUndo';
import { suspendedCardIds } from '@/engines/suspension';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';

vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));
vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 20_000 };
const text = reviewStudyText.session;

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  localStorage.clear();
});

async function open(count: number) {
  const typing = userEvent.setup();
  const rendered = await renderApp(SCREENS.review.path, {
    seed: async (api, user) => {
      await seedManualCards(api, user, { count, suspended: 0 });
    },
  });
  app = rendered;
  await typing.click(await screen.findByRole('button', { name: t.reviewSetup.start(count) }, WAIT));
  await screen.findByRole('button', { name: t.review.show }, WAIT);
  const events = (): Promise<AppEvent[]> =>
    rendered.api.repos.events.query({ userId: rendered.user.id });
  const reviews = async () =>
    (await events()).filter(
      (event): event is EventOf<'card_reviewed'> => event.type === 'card_reviewed',
    );
  const suspended = async () => suspendedCardIds(await events()).size;
  const undos = async () => (await events()).filter((event) => event.type === 'card_review_undone');
  const rate = async (key: string) => {
    await typing.keyboard(' ');
    await screen.findByRole('group', { name: t.review.answer });
    await typing.keyboard(key);
  };
  return { typing, events, reviews, undos, suspended, rate };
}

const undoButton = () => screen.findByRole('button', { name: text.undoRating }, WAIT);

it('con la bandera apagada no se ofrece y Z no hace nada', async () => {
  const { typing, undos, reviews, rate } = await open(2);
  await rate('3');
  expect(await screen.findByText(t.review.progress(2, 2))).toBeVisible();
  expect(screen.queryByRole('button', { name: text.undoRating })).toBeNull();
  await typing.keyboard('z');
  await typing.keyboard('{Control>}z{/Control}');
  expect(screen.getByText(t.review.progress(2, 2))).toBeVisible();
  expect(await undos()).toEqual([]);
  expect(await reviews()).toHaveLength(1);
});

describe.runIf(isPregradoBuild())('con la bandera prendida', () => {
  it('regresa a la tarjeta con su respuesta a la vista, y la cuenta una sola vez al volver a calificarla', async () => {
    writeStoredFlags({ reviewEventsV2: true });
    const { typing, events, reviews, undos, rate } = await open(2);
    expect(screen.queryByRole('button', { name: text.undoRating })).toBeNull();
    await rate('3');
    await typing.click(await undoButton());

    // La misma tarjeta, volteada y con el foco en la respuesta. Ya no hay nada más que deshacer
    expect(await screen.findByText(t.review.progress(1, 2), undefined, WAIT)).toBeVisible();
    expect(screen.getByRole('group', { name: t.review.rateQuestion })).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('group', { name: t.review.answer })).toHaveFocus();
    });
    expect(screen.getByText(text.ratingUndone)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.undoRating })).toBeNull();
    const [first] = await reviews();
    expect(await undos()).toMatchObject([
      { schemaVersion: 2, payload: { cardId: first?.payload.cardId, undoes: first?.id } },
    ]);

    // Se califica otra vez. Parte del mismo estado de antes y conserva lo que se tardó en voltearla
    await typing.keyboard('1');
    expect(await screen.findByText(t.review.progress(2, 3), undefined, WAIT)).toBeVisible();
    const second = (await reviews())[1];
    expect(second?.payload).toMatchObject({
      cardId: first?.payload.cardId,
      rating: 'again',
      stateBefore: first?.payload.stateBefore,
      msToReveal: first?.payload.msToReveal,
    });
    const counted = effectiveEvents(await events());
    expect(counted.filter((event) => event.type === 'card_reviewed')).toEqual([second]);
    expect(
      counted.some(
        (event) => event.type === 'xp_awarded' && event.payload.sourceEventId === first?.id,
      ),
    ).toBe(false);
  });

  it('con Z deshace Otra vez, quita la que se había formado al final y el cierre cuenta bien', async () => {
    writeStoredFlags({ reviewEventsV2: true });
    const { typing, events, undos, rate } = await open(2);
    await rate('1');
    expect(await screen.findByText(t.review.progress(2, 3))).toBeVisible();
    await undoButton();
    await typing.keyboard('z');
    expect(await screen.findByText(t.review.progress(1, 2), undefined, WAIT)).toBeVisible();
    // Solo se deshace la última. Otra Z no encuentra nada
    await typing.keyboard('z');
    expect(await undos()).toHaveLength(1);
    await typing.keyboard('3');
    expect(await screen.findByText(t.review.progress(2, 2), undefined, WAIT)).toBeVisible();
    await rate('3');
    expect(
      await screen.findByText(reviewStudyText.summary.allRecalled, undefined, WAIT),
    ).toBeVisible();
    await waitFor(async () => {
      expect(
        (await events()).find((event) => event.type === 'session_ended')?.payload,
      ).toMatchObject({ items: 2, reason: 'completed' });
    });
  });

  it('Ctrl Z también deshace, y recién suspendida una tarjeta la regresa a ella antes que a la calificación', async () => {
    writeStoredFlags({ reviewEventsV2: true });
    const { typing, undos, suspended, rate } = await open(4);
    await rate('3');
    await undoButton();
    await typing.keyboard('{Control>}z{/Control}');
    expect(await screen.findByText(t.review.progress(1, 4), undefined, WAIT)).toBeVisible();
    expect(await undos()).toHaveLength(1);
    await typing.keyboard('3');
    expect(await undoButton()).toHaveAttribute('aria-keyshortcuts');

    await typing.keyboard('s');
    expect(await screen.findByText(text.suspended, undefined, WAIT)).toBeInTheDocument();
    expect(await suspended()).toBe(1);
    // La calificación de antes todavía se deshace con su botón, que ya no anuncia la tecla
    await waitFor(async () => {
      expect(await undoButton()).not.toHaveAttribute('aria-keyshortcuts');
    });
    await typing.keyboard('{Control>}z{/Control}');
    expect(await screen.findByText(text.undone, undefined, WAIT)).toBeInTheDocument();
    expect(await suspended()).toBe(0);
    expect(await undos()).toHaveLength(1);

    // Ya sin nada suspendido, la misma tecla vuelve a ser de la calificación
    await waitFor(async () => {
      expect(await undoButton()).toHaveAttribute('aria-keyshortcuts');
    });
    await typing.keyboard('z');
    expect(await screen.findByText(t.review.progress(1, 4), undefined, WAIT)).toBeVisible();
    expect(await undos()).toHaveLength(2);
  });

  it('si después de suspender se califica otra, Z deshace esa calificación', async () => {
    writeStoredFlags({ reviewEventsV2: true });
    const { typing, undos, suspended, rate } = await open(3);
    await typing.keyboard('s');
    expect(await screen.findByText(text.suspended, undefined, WAIT)).toBeInTheDocument();
    await rate('3');
    expect(await undoButton()).toHaveAttribute('aria-keyshortcuts');
    expect(screen.getByText(text.suspended)).toBeInTheDocument();
    await typing.keyboard('z');
    expect(await screen.findByText(text.ratingUndone, undefined, WAIT)).toBeInTheDocument();
    expect(await undos()).toHaveLength(1);
    expect(await suspended()).toBe(1);
  });

  it('si no se puede guardar lo dice y se queda donde estaba', async () => {
    writeStoredFlags({ reviewEventsV2: true });
    const { typing, undos, rate } = await open(2);
    await rate('3');
    const button = await undoButton();
    // La bandera se apagó a media sesión, y entonces el evento no se puede guardar
    writeStoredFlags({ reviewEventsV2: false });
    await typing.click(button);
    expect(await screen.findByText(text.undoFailed, undefined, WAIT)).toBeInTheDocument();
    expect(screen.getByText(t.review.progress(2, 2))).toBeVisible();
    expect(await undos()).toEqual([]);
  });
});
