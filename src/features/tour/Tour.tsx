// El recorrido guiado (B15, 4.1 a 4.5 del plan de B15). Une la máquina de estados (tourMachine.ts) con la
// navegación, la búsqueda del ancla de cada paso (stepTarget.ts) y el globo (TourOverlay.tsx). Se carga con
// lazy desde TourLauncher solo cuando el recorrido empieza, así no pesa en el JavaScript inicial.
//
// Cada paso navega a su pantalla, espera hasta 3 segundos su ancla y muestra el globo junto a ella, o al
// centro si no la encuentra. Mientras llega el paso siguiente se queda el globo del anterior, para que la
// pantalla no quede sin explicación. Al terminar o saltar el alumno queda como visto en este navegador,
// vuelve a Inicio y el foco queda en su título. Cada cambio de paso se mide con track, que sin el permiso
// Medición de uso no deja salir nada.
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePreferences } from '@/app/preferences';
import { screenPath } from '@/app/screens';
import { track } from '@/data/analytics/catalog';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { focusHomeTitle } from './focusHomeTitle';
import { tourStepsFor, type TourAudience } from './steps';
import { ANCHOR_POLL_MS, probeStep, stepIsReady, targetOf } from './stepTarget';
import {
  IDLE,
  measurementsOf,
  pathOfStep,
  stepOf,
  tourReducerFor,
  type NavLayout,
  type TourAction,
  type TourMeasurement,
  type TourState,
  type TourTrigger,
} from './tourMachine';
import { markTourHandled } from './tourState';
import { TourOverlay, type TourChapter } from './TourOverlay';

/** Desde este ancho el globo deja de ser una hoja abajo. Es el sm de Tailwind (4.3) */
const WIDE_QUERY = '(min-width: 40rem)';

/**
 * Cómo navega el recorrido. Es la función de react-router, que le pasa TourLauncher. El recorrido diferido no
 * importa react-router por su cuenta, porque en el build un módulo nuevo que lo importe parte el JavaScript
 * inicial en más archivos y lo comprime peor (npm run budget)
 */
export type TourNavigate = (to: string) => void | Promise<void>;

export interface TourProps {
  /** Cómo empezó. auto es al terminar el registro y settings es Ver el recorrido de Configuración */
  trigger: TourTrigger;
  /** El alumno, para dejarlo como visto en este navegador al terminar */
  userId: string;
  /** Terminó o saltó. Quien montó el recorrido lo quita */
  onDone: () => void;
  /** La ruta de ahora, sin la base de la app */
  pathname: string;
  navigate: TourNavigate;
  /** Qué recorrido es. Sin decirlo es el de siempre. TourHost pasa la audiencia de la construcción */
  audience?: TourAudience;
  /** En qué paso empieza, para retomar donde se quedó */
  initialStep?: number;
  /** Cada paso al que llega, para recordarlo */
  onStep?: (index: number) => void;
  /**
   * Quien monta el recorrido decide qué pasa al terminar o saltar. Sin esto el alumno queda como visto, vuelve a
   * Inicio y se llama onDone
   */
  onEnd?: (outcome: 'completed' | 'skipped') => void;
  /** Cuando el recorrido es un capítulo. El globo dice su nombre y deja pasar al siguiente */
  chapter?: TourChapter;
  /** false cuando quien lo monta ya midió tour_started, para no repetirlo al retomar */
  measureStart?: boolean;
}

/** Lo que muestra el globo ahora. Es el último paso que ya encontró su ancla */
interface Shown {
  key: string;
  index: number;
  element: HTMLElement | null;
}

const NEXT: TourAction = { type: 'next' };
const BACK: TourAction = { type: 'back' };
const SKIP: TourAction = { type: 'skip' };

/** Manda a medir lo que dejó un cambio. Solo sale con el permiso, y un error de medición no rompe nada */
function emit(measurements: readonly TourMeasurement[]): void {
  for (const measurement of measurements) {
    switch (measurement.event) {
      case 'tour_started':
        track(measurement.event, measurement.props);
        break;
      case 'tour_step_viewed':
        track(measurement.event, measurement.props);
        break;
      case 'tour_completed':
        track(measurement.event, measurement.props);
        break;
      case 'tour_skipped':
        track(measurement.event, measurement.props);
        break;
    }
  }
}

export function Tour({
  trigger,
  userId,
  onDone,
  pathname,
  navigate,
  audience = 'enarm',
  initialStep = 0,
  onStep,
  onEnd,
  chapter,
  measureStart = true,
}: TourProps) {
  const steps = tourStepsFor(audience);
  const reduce = tourReducerFor(steps);
  const role = usePreferences((state) => state.role);
  const rail = useMediaQuery(DESKTOP_QUERY);
  const wide = useMediaQuery(WIDE_QUERY);
  const layout: NavLayout = rail ? 'rail' : 'bar';

  const [state, setState] = useState<TourState>(() => {
    let first = reduce(IDLE, { type: 'start', trigger });
    for (let at = 0; at < Math.min(initialStep, steps.length - 1); at += 1) {
      first = reduce(first, NEXT);
    }
    return first;
  });
  const [shown, setShown] = useState<Shown | null>(null);
  // Siempre el estado más nuevo, para que dos clics seguidos no se pisen antes de pintar
  const latest = useRef(state);
  const startMeasured = useRef(false);
  const navigatedFor = useRef(-1);

  // tour_started y el primer paso visto. La marca evita medirlos dos veces en desarrollo
  useEffect(() => {
    if (startMeasured.current) return;
    startMeasured.current = true;
    const first = measurementsOf(IDLE, latest.current, steps);
    emit(measureStart ? first : first.filter(({ event }) => event !== 'tour_started'));
    // steps no cambia en la vida del recorrido
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al empezar
  }, []);

  const act = useCallback(
    (action: TourAction) => {
      const previous = latest.current;
      const next = reduce(previous, action);
      if (next === previous) return;
      latest.current = next;
      emit(measurementsOf(previous, next, steps));
      setState(next);
      if (next.status === 'ended' && onEnd) {
        onEnd(next.outcome);
      } else if (next.status === 'ended') {
        // Terminó o saltó. Queda como visto, vuelve a Inicio y el foco va a su título (4.2)
        markTourHandled(userId);
        void navigate(screenPath('home'));
        onDone();
        focusHomeTitle();
      }
    },
    [navigate, onDone, onEnd, userId, steps, reduce],
  );

  const running = state.status === 'running';
  const index = state.status === 'running' ? state.index : -1;
  const step = state.status === 'running' ? stepOf(state, steps) : null;

  useEffect(() => {
    if (index >= 0) onStep?.(index);
  }, [index, onStep]);

  // Cada paso navega a su pantalla. Una sola vez por paso, aunque el alumno cambie de ruta por su cuenta
  useEffect(() => {
    if (step === null || navigatedFor.current === index) return;
    navigatedFor.current = index;
    const path = pathOfStep(step);
    if (pathname !== path) void navigate(path);
  }, [step, index, pathname, navigate]);

  // Espera la pantalla y el ancla del paso, hasta 3 segundos, y entonces muestra el globo
  useEffect(() => {
    if (step === null) return;
    const key = `${String(index)}:${layout}:${role}`;
    const startedAt = Date.now();
    let timer = 0;
    let cancelled = false;
    const attempt = () => {
      if (cancelled) return;
      const probe = probeStep(step, layout, role, document, audience);
      if (stepIsReady(probe, Date.now() - startedAt)) {
        const element = targetOf(probe);
        element?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        setShown({ key, index, element });
        return;
      }
      timer = window.setTimeout(attempt, ANCHOR_POLL_MS);
    };
    timer = window.setTimeout(attempt, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [step, index, layout, role, audience]);

  if (!running || shown === null) return null;
  return (
    <TourOverlay
      key={shown.key}
      index={shown.index}
      target={shown.element}
      layout={layout}
      audience={audience}
      chapter={chapter}
      phone={!wide}
      onNext={() => {
        act(NEXT);
      }}
      onBack={() => {
        act(BACK);
      }}
      onSkip={() => {
        act(SKIP);
      }}
    />
  );
}
