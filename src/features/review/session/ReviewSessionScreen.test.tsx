// @vitest-environment jsdom
// La sesión de repaso de pregrado en su propia dirección. Entrar sin nada elegido, suspender y deshacer, las acciones del
// menú, salir a media sesión con Escape, recargar y el renglón para invitar del cierre
import 'fake-indexeddb/auto';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import type { AppEvent } from '@/data/schemas/events';
import { seedManualCards } from '@/data/testing/seedCards';
import { suspendedCardIds } from '@/engines/suspension';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { progressFromRouteState, selectionFromRouteState, sessionRouteState } from './sessionRoute';
import { pastTapGuard } from '../testing/pastTapGuard';

vi.mock('@/ui/celebrate', () => ({ celebrate: () => undefined }));
// La invitación tiene sus propias pruebas. Aquí solo importa si el cierre la pide y en qué forma
vi.mock('@/features/invite/InviteNudge', () => ({
  InviteNudge: ({ variant }: { variant?: string }) => <p>{`Invitación ${variant ?? 'card'}`}</p>,
}));
// jsdom no trae la captura del puntero que usa el aviso al tocar su botón
Element.prototype.hasPointerCapture = () => false;
vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 20_000 };
const text = reviewStudyText.session;

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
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
  return { typing, events, router: rendered.router };
}

async function rateWith(typing: ReturnType<typeof userEvent.setup>, key: string) {
  await typing.keyboard(' ');
  await screen.findByRole('group', { name: t.review.answer });
  await typing.keyboard(key);
}

describe('lo que viaja en el estado de la ruta', () => {
  it('va y regresa igual, y lo que no es una selección no abre nada', () => {
    const selection = {
      mode: 'topic' as const,
      decks: new Set(['a', 'b']),
      topics: new Set(['c']),
      includeUntagged: false,
    };
    expect(selectionFromRouteState(sessionRouteState(selection))).toEqual(selection);
    for (const bad of [
      null,
      undefined,
      'x',
      {},
      { reviewSession: null },
      { reviewSession: { mode: 'otro', decks: [], topics: [] } },
      { reviewSession: { mode: 'today', decks: [1], topics: [] } },
    ]) {
      expect(selectionFromRouteState(bad)).toBeNull();
      expect(progressFromRouteState(bad)).toBeNull();
    }
    const progress = { startedAt: 5, queue: ['x'] };
    expect(progressFromRouteState(sessionRouteState(selection, progress))).toEqual(progress);
  });
});

describe('la sesión de repaso en su propia pantalla', () => {
  it('abrir la dirección sin nada elegido regresa a Repasar', async () => {
    app = await renderApp(shellNavText.paths.reviewSession);
    await waitFor(() => {
      expect(app?.router.state.location.pathname).toBe(SCREENS.review.path);
    }, WAIT);
  });

  it('la tecla S suspende la tarjeta, sigue con la otra y se puede deshacer', async () => {
    const { typing, events } = await open(2);
    await typing.keyboard('s');
    expect(await screen.findByText(text.suspended, undefined, WAIT)).toBeInTheDocument();
    expect(await screen.findByText('Pregunta 2')).toBeVisible();
    await waitFor(async () => {
      expect(suspendedCardIds(await events()).size).toBe(1);
    });
    await typing.click(screen.getByRole('button', { name: text.undo }));
    await waitFor(async () => {
      expect(suspendedCardIds(await events()).size).toBe(0);
    });
    // Suspender y deshacer solo agregan eventos, y nada cuenta como repasado
    const all = await events();
    expect(all.some((event) => event.type === 'cards_suspended')).toBe(true);
    expect(all.some((event) => event.type === 'card_reviewed')).toBe(false);
  });

  it('con el menú abierto las teclas son del menú y no califican', async () => {
    const { typing, events } = await open(1);
    await typing.keyboard(' ');
    await screen.findByRole('group', { name: t.review.rateQuestion });
    await typing.click(screen.getByRole('button', { name: text.more }));
    expect(await screen.findByRole('menuitem', { name: text.suspend })).toBeVisible();
    // No nació en un apunte ni en una clase, así que no ofrece esos caminos
    expect(screen.getAllByRole('menuitem')).toHaveLength(1);
    await typing.keyboard('3');
    expect((await events()).some((event) => event.type === 'card_reviewed')).toBe(false);
    // Escape cierra el menú y no saca de la sesión
    await typing.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('menuitem')).toBeNull();
    });
    expect(app?.router.state.location.pathname).toBe(shellNavText.paths.reviewSession);
    // El foco regresa a la respuesta y no a los tres puntos, así que la misma tecla ya califica
    expect(screen.getByRole('group', { name: t.review.answer })).toHaveFocus();
    await typing.keyboard('3');
    await waitFor(async () => {
      expect((await events()).filter((event) => event.type === 'card_reviewed')).toHaveLength(1);
    });
  });

  it('al cerrar el menú antes de ver la respuesta, trae la pregunta a la vista y Espacio la muestra', async () => {
    const { typing } = await open(1);
    const question = screen.getByRole('group', { name: text.question });
    const reveal = vi.fn();
    question.scrollIntoView = reveal;
    await typing.click(screen.getByRole('button', { name: text.more }));
    await screen.findByRole('menuitem', { name: text.suspend });
    expect(reveal).not.toHaveBeenCalled();
    await typing.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('menuitem')).toBeNull();
    });
    expect(question).toHaveFocus();
    // Lo mínimo, para que no brinque si ya se ve
    expect(reveal).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
    await typing.keyboard(' ');
    expect(await screen.findByRole('group', { name: t.review.rateQuestion })).toBeVisible();
  });

  it('el segundo toque en Mostrar respuesta no califica, y pasado un momento sí', async () => {
    const { typing, events } = await open(2);
    const rated = async () =>
      (await events()).filter((event) => event.type === 'card_reviewed').length;
    await typing.click(screen.getByRole('button', { name: t.review.show }));
    const good = screen.getByRole('button', { name: new RegExp(`^${t.review.ratings.good}`) });
    await typing.click(good);
    // Sigue en la misma tarjeta, con su respuesta
    expect(screen.getByRole('group', { name: t.review.answer })).toBeVisible();
    expect(await rated()).toBe(0);
    await pastTapGuard();
    await typing.click(good);
    await screen.findByText(t.review.progress(2, 2));
    await waitFor(async () => {
      expect(await rated()).toBe(1);
    });
  });

  it('con el teclado no hay espera, ni con la tecla ni con Enter sobre el botón', async () => {
    const { typing } = await open(2);
    await typing.keyboard(' ');
    screen.getByRole('button', { name: new RegExp(`^${t.review.ratings.easy}`) }).focus();
    await typing.keyboard('{Enter}');
    expect(await screen.findByText(t.review.progress(2, 2))).toBeVisible();
    await typing.keyboard(' 4');
    expect(
      await screen.findByRole('heading', { level: 1, name: t.review.doneTitle }, WAIT),
    ).toBeVisible();
  });

  it('Escape sale a Repasar, guarda lo calificado y anota la sesión como dejada a medias', async () => {
    const { typing, events, router } = await open(3);
    await rateWith(typing, '4');
    await screen.findByText(t.review.progress(2, 3));
    await typing.keyboard('{Escape}');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(SCREENS.review.path);
    });
    expect(await screen.findByRole('button', { name: t.reviewSetup.start(2) }, WAIT)).toBeVisible();
    await waitFor(async () => {
      const ended = (await events()).filter((event) => event.type === 'session_ended');
      expect(ended).toHaveLength(1);
      expect(ended[0]?.payload).toMatchObject({ reason: 'abandoned', items: 1 });
    });
  });

  it('tras Escape un aviso dice cuántas lleva, y Seguir regresa con las que faltan', async () => {
    const { typing, router } = await open(3);
    await rateWith(typing, '4');
    await screen.findByText(t.review.progress(2, 3));
    await typing.keyboard('{Escape}');
    expect(await screen.findByText(text.left(1, 3), undefined, WAIT)).toBeInTheDocument();
    await typing.click(screen.getByRole('button', { name: text.resume }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(shellNavText.paths.reviewSession);
    });
    expect(await screen.findByText(t.review.progress(1, 2), undefined, WAIT)).toBeVisible();
  });

  it('al estudiar un mazo completo, abrir otra vez la misma sesión no repite lo ya calificado', async () => {
    const { typing, router } = await open(3);
    const { decks, topics } = selectionFromRouteState(router.state.location.state) ?? {
      decks: new Set<string>(),
      topics: new Set<string>(),
    };
    const state = sessionRouteState({ mode: 'topic', decks, topics, includeUntagged: true });
    await act(() => router.navigate(shellNavText.paths.reviewSession, { state }));
    await screen.findByText(t.review.progress(1, 3), undefined, WAIT);
    // Una bien y otra que se olvidó, que todavía falta
    await rateWith(typing, '4');
    await screen.findByText(t.review.progress(2, 3));
    await rateWith(typing, '1');
    await screen.findByText(t.review.progress(3, 4));
    await act(() => router.navigate(shellNavText.paths.reviewSession, { state }));
    expect(await screen.findByText(t.review.progress(1, 2), undefined, WAIT)).toBeVisible();
  });

  it('Escape en el aviso de cambios sin guardar al salir no abre otro aviso', async () => {
    const { typing } = await open(1);
    await typing.keyboard('e');
    const form = await screen.findByRole('form', { name: text.editing });
    const [front] = within(form).getAllByRole('textbox');
    if (!front) throw new Error('falta el campo');
    await typing.type(front, ' cambiada');
    await typing.click(screen.getByRole('link', { name: /^Volver a / }));
    expect(await screen.findByRole('alertdialog')).toBeVisible();
    await typing.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(front).toHaveValue('Pregunta 1 cambiada');
  });

  it('salir sin haber calificado nada no anota ninguna sesión', async () => {
    const { typing, events, router } = await open(1);
    await typing.keyboard('{Escape}');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(SCREENS.review.path);
    });
    expect((await events()).some((event) => event.type.startsWith('session_'))).toBe(false);
  });

  it('al terminar anota un solo final, y volver después con todo hecho regresa a Repasar', async () => {
    const { typing, events, router } = await open(1);
    await rateWith(typing, '4');
    expect(
      await screen.findByRole('heading', { level: 1, name: t.review.doneTitle }),
    ).toBeVisible();
    expect(await screen.findByText('Invitación line', undefined, WAIT)).toBeVisible();
    await typing.click(
      within(screen.getByRole('main')).getByRole('link', {
        name: reviewStudyText.summary.backToStudy,
      }),
    );
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(SCREENS.review.path);
    });
    const ended = (await events()).filter((event) => event.type === 'session_ended');
    expect(ended).toHaveLength(1);
    expect(ended[0]?.payload).toMatchObject({ reason: 'completed', items: 1 });
    await act(() => router.navigate(-1));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(SCREENS.review.path);
    });
  });

  it('terminar sin repasar nada lo dice sin cifras ni invitación', async () => {
    const { typing } = await open(2);
    await typing.click(screen.getByRole('button', { name: t.review.finish }));
    expect(
      await screen.findByRole('heading', { level: 2, name: reviewStudyText.summary.noneTitle }),
    ).toBeVisible();
    expect(screen.queryByRole('region', { name: reviewStudyText.summary.chart })).toBeNull();
    expect(screen.queryByText('Invitación line')).toBeNull();
    expect(screen.getByRole('button', { name: reviewStudyText.summary.keepGoing })).toBeVisible();
  });
});
