// El recorrido guiado de pregrado, sobre el menú nuevo (Inicio, Cursos, Mis cursos, Estudio y el menú de cuenta).
// El recorrido del otro público no cambia y lo cubren sus propias pruebas
import { describe, expect, it } from 'vitest';
import { navForRole, phoneBarItems, topBarItems } from '@/app/navigation';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import { stepTextOf, tourTexts } from '@/i18n/tour';
import {
  NAV_MENU_ANCHOR,
  NAV_MORE_ANCHOR,
  NAV_TOP_MORE_ANCHOR,
  navAnchorOfPath,
  tourScreenOfPath,
} from './anchors';
import { PREGRADO_TOUR_STEPS, TOUR_STEPS, tourStepsFor } from './steps';
import {
  anchorOf,
  IDLE,
  measurementsOf,
  pathOfStep,
  progressOf,
  screenOf,
  stepOf,
  tourReducerFor,
} from './tourMachine';

const pregradoFlags = (flag: FeatureFlag): boolean =>
  isFeatureEnabled(flag, { appEnv: 'development', stored: null, audience: 'pregrado' });
const nav = navForRole('student', pregradoFlags);
const steps = tourStepsFor('pregrado');
const reduce = tourReducerFor(steps);

describe('recorrido de pregrado', () => {
  it('son seis pasos en el orden del menú nuevo y el otro recorrido no cambia', () => {
    expect([...PREGRADO_TOUR_STEPS]).toEqual([
      'welcome',
      'home',
      'courses',
      'myCourses',
      'study',
      'account',
    ]);
    expect(tourStepsFor('enarm')).toBe(TOUR_STEPS);
    expect(TOUR_STEPS).toHaveLength(8);
  });

  it('cada ancla de un paso existe en la barra de computadora y en el dock del teléfono', () => {
    const inRail = new Set([
      NAV_TOP_MORE_ANCHOR,
      ...topBarItems(nav).map((item) => navAnchorOfPath(item.path)),
    ]);
    const inBar = new Set([
      NAV_MORE_ANCHOR,
      ...phoneBarItems(nav).map((item) => navAnchorOfPath(item.path)),
    ]);
    for (const step of steps) {
      const rail = anchorOf(step, 'rail');
      const bar = anchorOf(step, 'bar');
      if (rail !== null) expect(inRail, `${step} en la barra`).toContain(rail);
      if (bar !== null) expect(inBar, `${step} en el teléfono`).toContain(bar);
    }
    // Ningún paso apunta a lo que ya no existe en el menú de pregrado
    for (const step of steps) {
      expect(anchorOf(step, 'rail')).not.toBe('nav-outlines');
      expect(anchorOf(step, 'rail')).not.toBe('nav-progress');
    }
  });

  it('el último paso señala el menú de cuenta y la bienvenida, el menú entero', () => {
    expect(anchorOf('account', 'rail')).toBe(NAV_TOP_MORE_ANCHOR);
    expect(anchorOf('account', 'bar')).toBe(NAV_MORE_ANCHOR);
    expect(anchorOf('welcome', 'rail', 'student', 'pregrado')).toBe(NAV_MENU_ANCHOR);
    expect(anchorOf('welcome', 'bar', 'student', 'pregrado')).toBe(NAV_MENU_ANCHOR);
    // En el ENARM la bienvenida sigue al centro
    expect(anchorOf('welcome', 'rail')).toBeNull();
    const centered = steps.filter((step) => anchorOf(step, 'rail', 'student', 'pregrado') === null);
    expect(centered).toEqual([]);
  });

  it('cada paso navega a una pantalla cuyo encabezado lleva su misma clave', () => {
    expect(pathOfStep('courses')).toBe('/cursos');
    expect(pathOfStep('myCourses')).toBe('/mis-cursos');
    expect(pathOfStep('study')).toBe(screenPath('review'));
    expect(pathOfStep('account')).toBe(screenPath('settings'));
    for (const step of steps) {
      expect(tourScreenOfPath(pathOfStep(step)), step).toBe(screenOf(step));
    }
  });

  it('avanza por los seis pasos, mide cada uno y termina en el sexto', () => {
    let state = reduce(IDLE, { type: 'start', trigger: 'auto' });
    expect(stepOf(state, steps)).toBe('welcome');
    for (let index = 1; index < steps.length; index += 1) {
      const next = reduce(state, { type: 'next' });
      expect(stepOf(next, steps)).toBe(steps[index]);
      expect(measurementsOf(state, next, steps)).toEqual([
        { event: 'tour_step_viewed', props: { step: steps[index] } },
      ]);
      state = next;
    }
    expect(progressOf(5, steps)).toEqual({ number: 6, total: 6, canGoBack: true, isLast: true });
    const ended = reduce(state, { type: 'next' });
    expect(ended).toMatchObject({ status: 'ended', outcome: 'completed' });
    expect(measurementsOf(state, ended, steps)).toEqual([
      { event: 'tour_completed', props: { step: 'account' } },
    ]);
  });

  it('los textos están completos, en tuteo y sin hablar del otro público', () => {
    const all = steps.map((step) => stepTextOf('pregrado', step));
    for (const { title, text } of all) {
      expect(title.length).toBeGreaterThan(2);
      expect(text.length).toBeGreaterThan(20);
      expect(`${title} ${text}`).not.toMatch(/enarm|residen|especialidad|[!¡:]/i);
    }
    expect(Object.keys(tourTexts.pregradoSteps)).toEqual([...PREGRADO_TOUR_STEPS]);
    expect(stepTextOf('pregrado', 'study').title).toBe('Estudio');
    // El otro recorrido conserva sus textos
    expect(stepTextOf('enarm', 'outlines')).toBe(tourTexts.steps.outlines);
  });
});
