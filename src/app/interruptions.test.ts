// @vitest-environment jsdom
import { matchRoutes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import { STORAGE_KEY as POMODORO_KEY } from '@/features/pomodoro/timer';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { examPaths } from '@/i18n/lanes/examPaths';
import { fileCardsPaths } from '@/i18n/lanes/fileCardsPaths';
import { shellNavText } from '@/i18n/lanes/shellNav';
import {
  hasWorkInProgress,
  isPaymentReturn,
  isUninterruptedPath,
  UNINTERRUPTED_PATHS,
} from './interruptions';
import { resetPageUseForTests, watchPageUse } from './pageUse';
import { routes } from './router';
import { screenPath } from './screens';

afterEach(() => {
  resetPageUseForTests();
  localStorage.clear();
  document.body.replaceChildren();
  window.history.replaceState(null, '', '/');
});

describe('rutas que no se interrumpen', () => {
  it.each([
    contentLaneText.paths.lesson.replace(':lessonId', 'clase-1'),
    contentLaneText.paths.quiz.replace(':quizId', 'quiz-1'),
    contentLaneText.paths.videoDemo,
    shellNavText.paths.reviewSession,
    shellNavText.paths.cardEditor,
    shellNavText.paths.cart,
    examPaths.index,
    examPaths.block.replace(':blockId', 'bloque-1'),
    fileCardsPaths.index,
    '/compra/resultado',
    accessLaneText.paths.signIn,
    accessLaneText.paths.signUp,
    accessLaneText.paths.forgot,
    accessLaneText.paths.changePassword,
    screenPath('onboarding'),
    screenPath('exam'),
    screenPath('question'),
    '/instructor/materias/materia-1/clases/clase-1',
    '/instructor/materias/materia-1/cuestionarios/quiz-1',
  ])('%s', (path) => {
    expect(isUninterruptedPath(path, '/')).toBe(true);
  });

  it.each([
    screenPath('home'),
    screenPath('decks'),
    screenPath('calendar'),
    screenPath('progress'),
    contentLaneText.paths.store,
    contentLaneText.paths.myCourses,
    shellNavText.paths.purchases,
    '/instructor',
    '/admin',
    '/clasesx',
  ])('%s sí se puede recargar sola', (path) => {
    expect(isUninterruptedPath(path, '/')).toBe(false);
  });

  it('en pregrado Repasar se puede, porque la sesión tiene su propia pantalla', () => {
    expect(isUninterruptedPath(screenPath('review'), '/')).toBe(!isPregradoBuild());
  });

  it('también reconoce la ruta cuando la app vive en una carpeta', () => {
    expect(isUninterruptedPath('/Studiare-ENARM/clase/1', '/Studiare-ENARM/')).toBe(true);
    expect(isUninterruptedPath('/Studiare-ENARM/calendario', '/Studiare-ENARM/')).toBe(false);
  });

  // Una ruta que se renombre en la app dejaría aquí un nombre que ya no protege nada
  it.runIf(isPregradoBuild())('cada una existe en la app', () => {
    const exists = (path: string) =>
      (matchRoutes(routes, path) ?? []).some(({ route }) => route.path && route.path !== '*');
    const outOfPregrado = ['/simular', '/tutor', '/suscripcion', '/compra-demostracion'];
    const missing = UNINTERRUPTED_PATHS.filter(
      (path) =>
        !outOfPregrado.includes(path) &&
        ![path, `${path}/x`, `${path}/resultado`, `${path}/entrar`].some(exists),
    );
    expect(missing).toEqual([]);
  });

  it('de vuelta del pago se reconoce aparte', () => {
    expect(isPaymentReturn('/compra/resultado', '/')).toBe(true);
    expect(isPaymentReturn('/carrito', '/')).toBe(false);
  });
});

describe('algo a medias en la pantalla', () => {
  it('en una pantalla tranquila no hay nada a medias', () => {
    document.body.innerHTML =
      '<main><p>Hola</p><video></video><iframe title="pago"></iframe></main>';
    expect(hasWorkInProgress()).toBe(false);
  });

  it('un formulario con cambios sin guardar, o una subida de video, que piden que el navegador pregunte', () => {
    const warn = (event: Event) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    expect(hasWorkInProgress()).toBe(true);
    window.removeEventListener('beforeunload', warn);
    expect(hasWorkInProgress()).toBe(false);
  });

  it('una nota a medio escribir', () => {
    watchPageUse('');
    const note = document.createElement('textarea');
    document.body.append(note);
    note.value = 'Repasar el';
    note.dispatchEvent(new Event('input', { bubbles: true }));
    expect(hasWorkInProgress()).toBe(true);
  });

  it('un video corriendo, y no uno en pausa', () => {
    const video = document.createElement('video');
    document.body.append(video);
    const paused = vi.spyOn(video, 'paused', 'get').mockReturnValue(false);
    expect(hasWorkInProgress()).toBe(true);
    paused.mockReturnValue(true);
    expect(hasWorkInProgress()).toBe(false);
  });

  it('un reproductor ajeno, del que no se sabe si corre', () => {
    document.body.innerHTML = '<iframe title="clase" allow="autoplay; encrypted-media"></iframe>';
    expect(hasWorkInProgress()).toBe(true);
  });

  it.each([
    '<div role="dialog"></div>',
    '<div role="alertdialog"></div>',
    '<dialog open></dialog>',
  ])('un diálogo abierto, %s', (html) => {
    document.body.innerHTML = html;
    expect(hasWorkInProgress()).toBe(true);
  });

  it('un Pomodoro que corre, y no uno en pausa ni uno que ya terminó', () => {
    const save = (status: string, endsAt: number | null) => {
      localStorage.setItem(POMODORO_KEY, JSON.stringify({ status, endsAt }));
    };
    save('running', Date.now() + 60_000);
    expect(hasWorkInProgress()).toBe(true);
    save('paused', null);
    expect(hasWorkInProgress()).toBe(false);
    save('running', Date.now() - 1);
    expect(hasWorkInProgress()).toBe(false);
  });

  it('una ruta que no se interrumpe', () => {
    window.history.replaceState(null, '', '/clase/clase-1');
    expect(hasWorkInProgress()).toBe(true);
  });
});
