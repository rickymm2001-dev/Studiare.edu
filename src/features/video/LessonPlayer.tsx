// Reproductor de las clases en video (C1, 4.1 del plan de pregrado). Pide a lesson-playback la dirección firmada
// y la pone en un marco de Bunny. Encima del marco, dentro del mismo contenedor, va la marca de agua con el correo
// del alumno. La pantalla completa es del contenedor y no del marco, así la marca no
// desaparece al agrandar. Estados de cargando, sin acceso y error. La página de clase (C2) lo usa con el id de la
// clase y nada más. Sin acceso, el navegador no recibe el id del video, solo la razón.
// Contra la captura casual (17 de diciembre de 2026, pedido de Ricardo) el contenedor se tapa con una capa negra
// cuando el alumno usa un atajo de captura (useCaptureShield), no abre el menú del clic derecho, no se deja
// arrastrar ni seleccionar, no se imprime, y el marco no puede abrir la ventana flotante. Nada de eso impide grabar
// la pantalla con otro programa o con otro dispositivo. Para eso está la marca con el correo
// El reproductor recuerda la velocidad elegida en este dispositivo (playbackRate.ts), salta 10 segundos con sus
// botones y con el teclado (playerKeys.ts, que no choca con los atajos del escudo) y, cerca del final de la última
// parte, ofrece la siguiente clase del temario a la que el alumno tiene acceso. No la abre solo
import { Maximize2, Minimize2, SkipForward } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { getCloud } from '@/data/cloud/client';
import {
  fetchPlayback,
  sendProgress,
  type PlaybackFailure,
  type PlaybackResult,
  type PlaybackStop,
  type Playback,
  type ProgressInput,
  type ProgressOutcome,
} from '@/data/video/lessonVideo';
import {
  breakContinuity,
  flush,
  initialWatchState,
  onTimeUpdate,
  type ProgressReport,
  type WatchState,
} from '@/engines/watchProgress';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Badge } from '@/ui/components/badge';
import { PlayMark } from '@/ui/components/play-mark';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { MIN_LESSON_SECONDS, recordStudyMark } from '../progress/studyMarks';
import { recordLocalWatch, readLocalWatch } from './localWatch';
import { DEFAULT_PLAYBACK_RATE, readSavedRate, saveRate } from './playbackRate';
import { connectPlayerBridge, type BridgeEvent, type PlayerBridge } from './playerBridge';
import { isNearEnd, keyContextOf, playerShortcut, SKIP_SECONDS, skipTarget } from './playerKeys';
import { watchPlayerSilence } from './playerSilence';
import { studyWatchCounter } from './studyWatch';
import { useCaptureShield } from './useCaptureShield';
import { useFullscreen } from './useFullscreen';
import { useLessonClockSource, type LessonMoment } from './useLessonClock';
import { useWatermarkGuard } from './watermarkGuard';
import { WatermarkOverlay } from './WatermarkOverlay';
import { connectYoutubeBridge, withYoutubeApi } from './youtubeBridge';
import { YoutubeControls } from './YoutubeControls';

const text = t.lanes.content.video;

export interface LessonPlayerProps {
  lessonId: string;
  part?: number;
  onPartChange?: (part: number) => void;
  /** Cómo se pide la reproducción. Por omisión, la función lesson-playback. Cambia solo en pruebas y en la demostración */
  load?: (lessonId: string, part: number) => Promise<PlaybackResult>;
  /**
   * Cómo se guarda el progreso. Por omisión, la función lesson-progress. Si contesta una razón, el acceso terminó o la
   * cuenta pasó a otro dispositivo a media clase, y el video se detiene con su aviso
   */
  report?: (input: ProgressInput) => Promise<ProgressOutcome>;
  /** Demostración. En lugar del marco se pinta un cuadro con su etiqueta, para ver la marca y la pantalla completa */
  demo?: boolean;
  /** Quien ve la clase. Con YouTube, dónde iba se guarda en este dispositivo con este id. Vacío no guarda nada */
  viewerId?: string;
  /**
   * La siguiente clase del temario a la que el alumno tiene acceso. Con ella, al terminar o cerca del final de la
   * última parte sale un botón que lleva ahí. Nunca se abre sola
   */
  nextLesson?: { title: string; href: string } | null;
  className?: string;
}

type View =
  | { status: 'loading' }
  | { status: 'error'; reason: PlaybackFailure }
  | { status: 'tampered' }
  | { status: 'stopped'; reason: PlaybackStop }
  | { status: 'ready'; playback: Playback };

/** Lo que contestó el servidor a una petición, con la llave de la petición para no mezclar una clase con otra */
interface Loaded {
  key: string;
  result: PlaybackResult;
}

async function defaultLoad(lessonId: string, part: number): Promise<PlaybackResult> {
  const cloud = getCloud();
  return cloud ? fetchPlayback(cloud, lessonId, part) : { ok: false, reason: 'failed' };
}

async function defaultReport(input: ProgressInput): Promise<ProgressOutcome> {
  const cloud = getCloud();
  return cloud ? sendProgress(cloud, input) : false;
}

/**
 * Entrar de nuevo cuando la sesión terminó, y regresar a esta misma clase. Va aparte para leer la dirección solo
 * cuando se pinta
 */
function SignInAgain() {
  const { pathname, search } = useLocation();
  return (
    <Button asChild className="self-start">
      <Link to={t.lanes.access.paths.signIn} state={{ from: `${pathname}${search}` }}>
        {text.signIn}
      </Link>
    </Button>
  );
}

export function LessonPlayer({
  lessonId,
  part = 1,
  onPartChange,
  load = defaultLoad,
  report = defaultReport,
  demo = false,
  viewerId = '',
  nextLesson = null,
  className,
}: LessonPlayerProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [tamperedKey, setTamperedKey] = useState<string | null>(null);
  // La petición cuya clase el servidor ya no deja seguir, y por qué
  const [stopped, setStopped] = useState<{ key: string; reason: PlaybackStop } | null>(null);
  const [reload, setReload] = useState(0);
  // Cada clase, parte o recarga es una petición distinta. Lo que llegó de otra no se mezcla con esta
  const requestKey = `${lessonId}|${String(part)}|${String(reload)}`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const fullscreen = useFullscreen(containerRef);

  // Pedir la reproducción, cada vez que cambia la clase, la parte o se pide volver a cargar
  // load va en una referencia. Quien llama puede pasar una función nueva en cada render sin repetir la petición
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);
  useEffect(() => {
    let cancelled = false;
    void loadRef.current(lessonId, part).then((result) => {
      if (!cancelled) setLoaded({ key: requestKey, result });
    });
    return () => {
      cancelled = true;
    };
  }, [lessonId, part, requestKey]);

  let view: View = { status: 'loading' };
  if (tamperedKey === requestKey) view = { status: 'tampered' };
  else if (stopped?.key === requestKey) view = { status: 'stopped', reason: stopped.reason };
  else if (loaded?.key === requestKey) {
    view = loaded.result.ok
      ? { status: 'ready', playback: loaded.result.playback }
      : { status: 'error', reason: loaded.result.reason };
  }

  const playback = view.status === 'ready' ? view.playback : null;

  // El botón de play de Studiare, encima del marco. Tapa el triángulo del reproductor antes de empezar y en pausa.
  // Al tocarlo se esconde de inmediato y pide play al reproductor. Si el reproductor no obedece (por ejemplo, un
  // navegador que no deja arrancar desde fuera del marco), queda su propio botón debajo y el siguiente pause lo
  // vuelve a mostrar. Cada video nuevo empieza con él
  const bridgeRef = useRef<PlayerBridge | null>(null);
  const [coverState, setCoverState] = useState<{ key: string; shown: 'start' | 'paused' | null }>({
    key: '',
    shown: 'start',
  });
  const videoKey = playback ? `${requestKey}|${playback.embedUrl}` : '';
  const cover = coverState.key === videoKey ? coverState.shown : 'start';
  const showCover = useCallback(
    (shown: 'start' | 'paused' | null) => {
      setCoverState({ key: videoKey, shown });
    },
    [videoKey],
  );
  const showCoverRef = useRef(showCover);
  useEffect(() => {
    showCoverRef.current = showCover;
  }, [showCover]);
  // El tiempo del video de YouTube para la barra de Studiare. Cambia una vez por segundo
  const [youtubeClock, setYoutubeClock] = useState({ seconds: 0, duration: 0 });
  // Dónde va el video, con cualquiera de los dos reproductores, para saltar desde ahí sin volver a pintar
  const positionRef = useRef({ seconds: 0, duration: 0 });
  /**
   * Los dos botones grandes, el de play y el escudo que pausa, se desmontan al tocarlos. Sin esto el foco se iría al
   * cuerpo de la página y los atajos de teclado dejarían de funcionar justo después de darle play. El foco pasa al
   * contenedor solo en ese caso. Si está en otro control, como la barra, se queda ahí
   */
  const holdFocus = () => {
    const box = containerRef.current;
    const active = document.activeElement;
    if (!box) return;
    const leaving =
      active instanceof HTMLElement &&
      (active.dataset.playCover !== undefined || active.dataset.youtubeShield !== undefined);
    if (active === null || active === document.body || leaving) box.focus({ preventScroll: true });
  };
  const onCoverPlay = () => {
    holdFocus();
    showCover(null);
    bridgeRef.current?.play();
  };
  const onPause = () => {
    holdFocus();
    bridgeRef.current?.pause();
  };

  // La velocidad elegida, que se recuerda en este dispositivo entre clases y entre sesiones
  const [rate, setRate] = useState(readSavedRate);
  const rateRef = useRef(rate);
  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);
  const onRate = (next: number) => {
    setRate(next);
    saveRate(next);
    bridgeRef.current?.setRate?.(next);
  };

  // Cerca del final, o ya terminado. Con eso sale el botón de la siguiente clase
  const [ending, setEnding] = useState({ key: '', near: false });
  const nearEnd = ending.key === videoKey && ending.near;
  const showEnding = useCallback(
    (near: boolean) => {
      setEnding({ key: videoKey, near });
    },
    [videoKey],
  );
  const showEndingRef = useRef(showEnding);
  useEffect(() => {
    showEndingRef.current = showEnding;
  }, [showEnding]);

  // El marco de Bunny que lleva demasiado sin decir nada (playerSilence.ts). Con la llave del video, para que otra
  // clase, otra parte u otro intento empiecen sin el aviso
  const [silentKey, setSilentKey] = useState<string | null>(null);
  const silent = playback !== null && silentKey === videoKey;
  const showSilent = useCallback(
    (on: boolean) => {
      setSilentKey(on ? videoKey : null);
    },
    [videoKey],
  );
  const showSilentRef = useRef(showSilent);
  useEffect(() => {
    showSilentRef.current = showSilent;
  }, [showSilent]);
  // El último marco que contestó. ready llega una sola vez, así que con ese ya no se vuelve a contar
  const heardFrameRef = useRef<HTMLIFrameElement | null>(null);

  // La marca de agua vigilada. Si falta o está escondida, el video se desmonta y queda el aviso
  const onTamper = useCallback(() => {
    setTamperedKey(requestKey);
  }, [requestKey]);
  useWatermarkGuard(containerRef, playback !== null, onTamper);

  // Un atajo de captura pausa el video y tapa el contenedor. La capa se quita sola y el video se queda en pausa
  const onCapture = useCallback(() => {
    bridgeRef.current?.pause();
  }, []);
  const shielded = useCaptureShield(onCapture);

  // Progreso. Con los avisos del reproductor, de Bunny o de YouTube, cuando el servidor dice progressTracking
  const stateRef = useRef<WatchState>(initialWatchState());
  const reportRef = useRef(report);
  useEffect(() => {
    reportRef.current = report;
  }, [report]);
  const durationRef = useRef(0);
  const clockSource = useLessonClockSource();
  // Salto a otra parte que espera al ready de esa parte
  const pendingSeekRef = useRef<LessonMoment | null>(null);
  const onPartChangeRef = useRef(onPartChange);
  useEffect(() => {
    onPartChangeRef.current = onPartChange;
  }, [onPartChange]);
  useEffect(() => {
    pendingSeekRef.current = null;
  }, [lessonId]);

  const send = useCallback(
    (result: ProgressReport | null, closing = false) => {
      if (result === null || demo) return;
      void reportRef
        .current({
          keepalive: closing,
          lessonId,
          part,
          position: result.position,
          delta: result.delta,
          duration: durationRef.current,
        })
        .then((outcome) => {
          // Lleva la llave de su petición. La respuesta tardía de otra clase o de antes de recargar no detiene esta
          if (typeof outcome === 'string') setStopped({ key: requestKey, reason: outcome });
        });
    },
    [lessonId, part, demo, requestKey],
  );

  // Con YouTube lo visto se guarda también en este dispositivo, que es el respaldo cuando el servidor todavía no
  // cuenta. viewerId va en una referencia para no reconectar
  const viewerRef = useRef(viewerId);
  useEffect(() => {
    viewerRef.current = viewerId;
  }, [viewerId]);

  /**
   * La cuenta de reproducción continua de este paso por el video. Al juntar lo que pide la racha deja una marca de
   * estudio en este dispositivo, una vez. La vista del equipo no deja marca
   */
  const studyCounter = useCallback(
    (current: Playback) =>
      studyWatchCounter(MIN_LESSON_SECONDS, () => {
        if (!current.staff) recordStudyMark(viewerRef.current, 'lesson');
      }),
    [],
  );

  /** El botón de play sigue al reproductor. Se va al arrancar y vuelve en pausa o al terminar */
  const followCover = useCallback((type: BridgeEvent['type']) => {
    if (type === 'play') showCoverRef.current(null);
    else if (type === 'pause') showCoverRef.current('paused');
    // Al terminar vuelve el botón completo, que tapa la pantalla final del reproductor
    else if (type === 'ended') showCoverRef.current('start');
  }, []);

  /**
   * YouTube. Enciende el reloj de la clase con sus avisos, recuerda en este dispositivo dónde iba el alumno y, al
   * darle play desde el principio, lo lleva a ese minuto. Con progressTracking manda además lo visto al servidor,
   * con la misma cuenta que en Bunny (solo la reproducción continua) y la misma función. El servidor vuelve a topar
   * lo que llega, porque el navegador puede mentir
   */
  const connectYoutube = useCallback(
    (frame: HTMLIFrameElement, current: Playback): (() => void) => {
      let lastSaved = 0;
      let resumed = false;
      let lastSeconds = 0;
      let duration = current.durationSeconds ?? 0;
      let shownSecond = -1;
      let near = false;
      const tracking = current.progressTracking;
      stateRef.current = initialWatchState(current.resumeSeconds);
      durationRef.current = duration;
      positionRef.current = { seconds: 0, duration };
      const study = studyCounter(current);
      /** YouTube olvida la velocidad con cada video. Se vuelve a pedir la que el alumno eligió */
      const applyRate = () => {
        if (rateRef.current !== DEFAULT_PLAYBACK_RATE) bridge.setRate?.(rateRef.current);
      };
      const markEnding = (next: boolean) => {
        if (next === near) return;
        near = next;
        showEndingRef.current(next);
      };
      const flushNow = (closing = false) => {
        if (!tracking) return;
        const result = flush(stateRef.current);
        stateRef.current = result.state;
        send(result.report, closing);
      };
      /** Un salto pedido desde la página no es reproducción. Corta la cuenta para que no sume */
      const jumpTo = (seconds: number) => {
        stateRef.current = breakContinuity(stateRef.current);
        bridge.seek(seconds);
      };
      setYoutubeClock({ seconds: 0, duration });
      const save = (force = false) => {
        const at = Date.now();
        if (!force && at - lastSaved < 5000) return;
        lastSaved = at;
        recordLocalWatch(viewerRef.current, lessonId, current.part, lastSeconds, duration);
      };
      const bridge: PlayerBridge = connectYoutubeBridge(frame, (event) => {
        followCover(event.type);
        switch (event.type) {
          case 'ready': {
            applyRate();
            const pending = pendingSeekRef.current;
            if (pending?.part === current.part) {
              pendingSeekRef.current = null;
              resumed = true;
              jumpTo(pending.seconds);
            }
            break;
          }
          case 'play': {
            applyRate();
            if (resumed) break;
            resumed = true;
            // Dónde iba. Primero lo que guardó este dispositivo, que es la posición exacta. Si no hay, lo que
            // sabe el servidor, que es hasta dónde llegó en cualquier dispositivo
            const saved = readLocalWatch(viewerRef.current, lessonId, current.part);
            const end = saved?.duration ?? duration;
            const position = saved?.position ?? (tracking ? current.resumeSeconds : 0);
            if (lastSeconds < 5 && position > 10 && (end === 0 || position < end - 10)) {
              jumpTo(position);
            }
            break;
          }
          case 'timeupdate': {
            if (event.duration > 0) duration = Math.floor(event.duration);
            lastSeconds = event.seconds;
            positionRef.current = { seconds: event.seconds, duration };
            study.time(event.seconds, duration);
            markEnding(isNearEnd(event.seconds, duration));
            if (tracking) {
              durationRef.current = duration;
              const result = onTimeUpdate(stateRef.current, event.seconds, duration || null);
              stateRef.current = result.state;
              send(result.report);
            }
            clockSource?.publish({ part: current.part, seconds: event.seconds });
            if (Math.floor(event.seconds) !== shownSecond) {
              shownSecond = Math.floor(event.seconds);
              setYoutubeClock({ seconds: event.seconds, duration });
            }
            if (event.seconds > 0) save();
            break;
          }
          case 'pause':
          case 'ended':
            if (event.type === 'ended') markEnding(true);
            study.stop();
            if (lastSeconds > 0) save(true);
            flushNow();
            stateRef.current = breakContinuity(stateRef.current);
            break;
          default:
            break;
        }
      });
      const detach = clockSource?.attach({
        seek: (moment) => {
          if (moment.part === current.part) {
            // Un salto pedido gana sobre retomar donde iba
            resumed = true;
            jumpTo(moment.seconds);
            return;
          }
          const change = onPartChangeRef.current;
          if (!change || !current.parts.some((item) => item.part === moment.part)) return;
          pendingSeekRef.current = moment;
          change(moment.part);
        },
      });
      // Al esconder o cerrar la pestaña el último aviso sale con keepalive, para que no se pierda
      const onHidden = () => {
        if (document.visibilityState === 'hidden') flushNow(true);
      };
      const onPageHide = () => {
        flushNow(true);
      };
      if (tracking) {
        document.addEventListener('visibilitychange', onHidden);
        window.addEventListener('pagehide', onPageHide);
      }
      bridgeRef.current = bridge;
      return () => {
        document.removeEventListener('visibilitychange', onHidden);
        window.removeEventListener('pagehide', onPageHide);
        if (lastSeconds > 0) save(true);
        bridgeRef.current = null;
        bridge.destroy();
        detach?.();
        clockSource?.clear();
        flushNow(true);
      };
    },
    [lessonId, clockSource, followCover, send, studyCounter],
  );

  useEffect(() => {
    // El puente se conecta con todo origen de Bunny, aun sin progreso, y con YouTube para el reloj de la clase. La
    // demostración no tiene
    if (!playback || demo) return;
    const frame = frameRef.current;
    if (!frame) return;
    if (playback.mode === 'youtube' || playback.fallback) {
      return connectYoutube(frame, playback);
    }
    // El progreso al servidor sale solo con progressTracking
    const tracking = playback.progressTracking;
    stateRef.current = initialWatchState(playback.resumeSeconds);
    durationRef.current = playback.durationSeconds ?? 0;
    positionRef.current = { seconds: 0, duration: durationRef.current };
    const study = studyCounter(playback);
    let near = false;
    const markEnding = (next: boolean) => {
      if (next === near) return;
      near = next;
      showEndingRef.current(next);
    };
    const flushNow = (closing = false) => {
      if (!tracking) return;
      const result = flush(stateRef.current);
      stateRef.current = result.state;
      send(result.report, closing);
    };
    let heard = heardFrameRef.current === frame;
    const stopSilence = heard
      ? undefined
      : watchPlayerSilence(frame, () => {
          showSilentRef.current(true);
        });
    const bridge: PlayerBridge = connectPlayerBridge(frame, (event) => {
      // Cualquier mensaje prueba que el marco cargó, no solo ready. Si llega tarde, el aviso se quita
      if (!heard) {
        heard = true;
        heardFrameRef.current = frame;
        stopSilence?.();
        showSilentRef.current(false);
      }
      followCover(event.type);
      switch (event.type) {
        case 'ready': {
          // Un salto pedido a esta parte gana sobre reanudar
          const pending = pendingSeekRef.current;
          if (pending?.part === playback.part) {
            pendingSeekRef.current = null;
            bridge.seek(pending.seconds);
            break;
          }
          // Retoma donde iba, salvo que ya casi lo hubiera terminado
          const duration = playback.durationSeconds ?? 0;
          if (
            tracking &&
            playback.resumeSeconds > 10 &&
            (duration === 0 || playback.resumeSeconds < duration - 10)
          ) {
            bridge.seek(playback.resumeSeconds);
          }
          break;
        }
        case 'timeupdate': {
          if (event.seconds >= 0) {
            clockSource?.publish({ part: playback.part, seconds: event.seconds });
          }
          if (event.duration > 0) durationRef.current = Math.floor(event.duration);
          positionRef.current = { seconds: event.seconds, duration: durationRef.current };
          study.time(event.seconds, durationRef.current);
          markEnding(isNearEnd(event.seconds, durationRef.current));
          if (!tracking) break;
          const result = onTimeUpdate(stateRef.current, event.seconds, durationRef.current || null);
          stateRef.current = result.state;
          send(result.report);
          break;
        }
        case 'pause':
        case 'ended':
        case 'seeked':
          if (event.type === 'ended') markEnding(true);
          study.stop();
          if (!tracking) break;
          flushNow();
          stateRef.current = breakContinuity(stateRef.current);
          break;
        default:
          break;
      }
    });
    const detach = clockSource?.attach({
      seek: (moment) => {
        if (moment.part === playback.part) {
          bridge.seek(moment.seconds);
          return;
        }
        // Otra parte. Pide el cambio y el salto espera al ready de esa parte
        const change = onPartChangeRef.current;
        if (!change || !playback.parts.some((item) => item.part === moment.part)) return;
        pendingSeekRef.current = moment;
        change(moment.part);
      },
    });
    // Al esconder o cerrar la pestaña el último aviso sale con keepalive, para que no se pierda
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flushNow(true);
    };
    const onPageHide = () => {
      flushNow(true);
    };
    if (tracking) {
      document.addEventListener('visibilitychange', onHidden);
      window.addEventListener('pagehide', onPageHide);
    }
    bridgeRef.current = bridge;
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onPageHide);
      stopSilence?.();
      bridgeRef.current = null;
      bridge.destroy();
      detach?.();
      clockSource?.clear();
      flushNow(true);
    };
  }, [playback, send, demo, clockSource, connectYoutube, followCover, studyCounter]);

  const frameCanShow = playback !== null;
  // Con YouTube el botón de Studiare tapa por completo el marco antes de empezar y al terminar, y en pausa tapa
  // arriba el título y abajo los botones, para que no se vea Mirar en YouTube ni lleve a su sitio
  const youtubeFrame = playback !== null && (playback.mode === 'youtube' || playback.fallback);

  /**
   * Salta unos segundos hacia atrás o hacia adelante desde donde va el video. Un salto no es reproducción, así que
   * corta la cuenta de lo visto. Antes de empezar, o ya terminado, no hace nada
   */
  const skip = (delta: number) => {
    const bridge = bridgeRef.current;
    if (!bridge || cover === 'start') return;
    const { seconds, duration } = positionRef.current;
    const target = skipTarget(seconds, duration, delta);
    stateRef.current = breakContinuity(stateRef.current);
    positionRef.current = { seconds: target, duration };
    if (youtubeFrame) setYoutubeClock((before) => ({ ...before, seconds: target }));
    bridge.seek(target);
  };

  // Atajos de teclado, solo con el foco dentro del reproductor. Nunca en un campo editable, nunca con un
  // modificador apretado y nunca mientras el escudo de captura tapa el video. La tecla sigue su camino para los
  // demás. Aquí solo se evita que el espacio y las flechas muevan la página
  const onPlayerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (shielded || demo || !bridgeRef.current) return;
    const action = playerShortcut(event, keyContextOf(event.target));
    if (action === null) return;
    event.preventDefault();
    if (action === 'toggle') {
      // Una tecla que se queda apretada repite su aviso. Pausar y reanudar muchas veces por segundo no sirve
      if (event.repeat) return;
      if (cover === null) onPause();
      else onCoverPlay();
    } else {
      skip(action === 'back' ? -SKIP_SECONDS : SKIP_SECONDS);
    }
  };

  // La siguiente clase se ofrece en la última parte, al terminar o cerca del final
  const lastPart = playback?.parts.every((item) => item.part <= playback.part) === true;
  const offeredNext = !demo && lastPart && nearEnd ? nextLesson : null;

  return (
    // print:hidden va aquí y no en el contenedor. La vigilancia de la marca revisa del contenedor hacia adentro, y
    // si al imprimir viera el contenedor escondido detendría el video
    <section
      aria-label={text.regionLabel}
      className={cn('flex flex-col gap-3 print:hidden', className)}
    >
      {view.status === 'loading' ? <LoadingState label={text.loading} /> : null}
      {view.status === 'error' ? (
        <ErrorState
          title={text.states[view.reason].title}
          description={text.states[view.reason].description}
          {...(view.reason === 'failed' ||
          view.reason === 'not_configured' ||
          view.reason === 'rate_limited' ||
          view.reason === 'device'
            ? {
                onRetry: () => {
                  setReload((value) => value + 1);
                },
              }
            : {})}
        />
      ) : null}
      {/* Sin sesión el aviso solo no basta. El botón lleva a entrar y regresa a la clase */}
      {view.status === 'error' && view.reason === 'unauthorized' ? <SignInAgain /> : null}
      {view.status === 'tampered' ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="font-semibold text-fg">{text.tampered.title}</p>
          <p className="max-w-prose text-fg-muted">{text.tampered.description}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setReload((value) => value + 1);
            }}
          >
            {text.retry}
          </Button>
        </div>
      ) : null}
      {/* El acceso terminó a media clase. No es un error, se dice qué pasó y qué sigue */}
      {view.status === 'stopped' ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="font-semibold text-fg">{text.stopped[view.reason].title}</p>
          <p className="max-w-prose text-fg-muted">{text.stopped[view.reason].description}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setReload((value) => value + 1);
            }}
          >
            {text.stopped.check}
          </Button>
        </div>
      ) : null}

      {frameCanShow ? (
        <>
          <div
            ref={containerRef}
            // Sin menú del clic derecho y sin arrastrar, en todos los modos. Dentro del marco de Bunny manda Bunny
            onContextMenu={(event) => {
              event.preventDefault();
            }}
            onDragStart={(event) => {
              event.preventDefault();
            }}
            // No entra con tabulador. Recibe el foco al tocar el video, para que los atajos funcionen ahí
            tabIndex={-1}
            onKeyDown={onPlayerKeyDown}
            className={cn(
              'group/player relative w-full overflow-hidden bg-black select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-indicator focus-visible:ring-inset',
              fullscreen.active
                ? fullscreen.simulated
                  ? 'fixed inset-0 z-50 h-dvh w-screen'
                  : 'h-full w-full'
                : 'aspect-video rounded-xl',
            )}
          >
            {demo ? (
              <div
                data-demo-frame=""
                className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center text-white"
              >
                <Badge variant="simulated">{text.demo.label}</Badge>
                <p className="max-w-md text-sm">{text.demo.body}</p>
              </div>
            ) : (
              <iframe
                ref={frameRef}
                key={playback.embedUrl}
                src={
                  playback.mode === 'youtube' || playback.fallback
                    ? withYoutubeApi(playback.embedUrl, window.location.origin)
                    : playback.embedUrl
                }
                title={text.frameTitle}
                // Sin permiso de pantalla completa a propósito. La pantalla completa es la del contenedor. La ventana
                // flotante (picture-in-picture) se niega de forma expresa, porque sin eso el navegador la permite
                allow="autoplay; encrypted-media; picture-in-picture 'none'"
                referrerPolicy="strict-origin-when-cross-origin"
                // Con YouTube el marco no recibe el mouse ni el teclado. Se maneja con los controles de Studiare
                tabIndex={youtubeFrame ? -1 : undefined}
                className={cn(
                  'absolute inset-0 h-full w-full border-0',
                  youtubeFrame && 'pointer-events-none',
                )}
              />
            )}
            {cover ? (
              <button
                type="button"
                data-play-cover={cover}
                onClick={onCoverPlay}
                aria-label={text.play}
                className={cn(
                  'group absolute inset-0 z-[5] flex items-center justify-center focus-visible:outline-none',
                  cover === 'start'
                    ? youtubeFrame
                      ? 'bg-[#011a3d]'
                      : 'bg-[#011a3d]/55'
                    : 'bg-black/25',
                )}
              >
                {youtubeFrame && cover === 'paused' ? (
                  <>
                    <span
                      aria-hidden
                      data-cover-band="top"
                      className="absolute inset-x-0 top-0 h-[max(3.5rem,14%)] bg-[#011a3d]"
                    />
                    <span
                      aria-hidden
                      data-cover-band="bottom"
                      className="absolute inset-x-0 bottom-0 h-[max(3.5rem,14%)] bg-[#011a3d]"
                    />
                  </>
                ) : null}
                <span className="relative flex size-18 items-center justify-center rounded-full bg-white shadow-lg ring-white/60 transition-transform duration-150 group-hover:scale-105 group-focus-visible:ring-4 sm:size-22">
                  <PlayMark
                    tone="brand"
                    className="size-11 translate-x-[6%] text-[#01337a] sm:size-14"
                  />
                </span>
              </button>
            ) : null}
            {youtubeFrame && !demo ? (
              <YoutubeControls
                playing={cover === null}
                started={cover !== 'start'}
                seconds={youtubeClock.seconds}
                duration={youtubeClock.duration}
                rate={rate}
                onPlay={onCoverPlay}
                onPause={onPause}
                onSeek={(seconds) => {
                  setYoutubeClock((before) => ({ ...before, seconds }));
                  positionRef.current = { ...positionRef.current, seconds };
                  bridgeRef.current?.seek(seconds);
                }}
                onSkip={skip}
                onRate={onRate}
                onMuted={(muted) => bridgeRef.current?.setMuted?.(muted)}
              />
            ) : null}
            {offeredNext ? (
              // Encima del botón de play y de la barra, debajo de la marca de agua y del escudo de captura
              <Link
                to={offeredNext.href}
                data-next-lesson=""
                aria-label={text.nextLesson.label(offeredNext.title)}
                className={cn(
                  'absolute right-3 z-[7] flex min-h-9 items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold text-[#01337a] shadow-lg hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black focus-visible:outline-none',
                  youtubeFrame ? 'bottom-20 sm:bottom-16' : 'top-14',
                )}
              >
                {text.nextLesson.action}
                <SkipForward aria-hidden className="size-4" />
              </Link>
            ) : null}
            <WatermarkOverlay email={playback.watermark.email} code={playback.watermark.code} />
            <button
              type="button"
              onClick={fullscreen.toggle}
              aria-pressed={fullscreen.active}
              aria-label={fullscreen.active ? text.fullscreen.exit : text.fullscreen.enter}
              className="absolute top-2 right-2 z-20 flex size-9 pointer-coarse:size-11 items-center justify-center rounded-full bg-black/50 text-white opacity-70 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            >
              {fullscreen.active ? (
                <Minimize2 aria-hidden className="size-4" />
              ) : (
                <Maximize2 aria-hidden className="size-4" />
              )}
            </button>
            {shielded ? (
              // Encima de todo, del marco, de la marca y de los controles. No recibe el foco
              <div
                role="status"
                data-capture-shield=""
                className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-1 bg-black p-6 text-center text-white"
              >
                <p className="text-sm font-semibold sm:text-base">{text.captureShield.title}</p>
                <p className="max-w-md text-xs text-white/80 sm:text-sm">
                  {text.captureShield.description}
                </p>
              </div>
            ) : null}
          </div>

          {/* Debajo del contenedor y no encima. El marco se queda por si contesta tarde, y la vigilancia de la marca
              no lo ve */}
          {silent ? (
            <div role="alert" className="flex flex-col items-start gap-2">
              <p className="font-semibold text-fg">{text.silent.title}</p>
              <p className="max-w-prose text-fg-muted">{text.silent.description}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setReload((value) => value + 1);
                  }}
                >
                  {text.silent.retry}
                </Button>
                <Button asChild variant="ghost">
                  <Link to={shellNavText.paths.help}>{shellNavText.nav.help}</Link>
                </Button>
              </div>
            </div>
          ) : null}
          {demo ? <p className="text-sm text-fg-muted">{text.demo.notice}</p> : null}
          {playback.staff ? <p className="text-sm text-fg-muted">{text.staffNotice}</p> : null}
          {playback.parts.length > 1 ? (
            <nav aria-label={text.parts.label} className="flex flex-wrap gap-2">
              {playback.parts.map((item) => (
                <Button
                  key={item.part}
                  size="sm"
                  variant={item.part === playback.part ? 'primary' : 'secondary'}
                  aria-current={item.part === playback.part ? 'true' : undefined}
                  onClick={() => onPartChange?.(item.part)}
                  // Un nombre de parte largo baja de renglón en vez de salirse de la pantalla del teléfono, y ahí el
                  // botón mide los 44 px de un dedo
                  className="max-w-full py-1 whitespace-normal wrap-anywhere max-lg:min-h-11"
                >
                  {item.title !== '' ? item.title : text.parts.part(item.part)}
                </Button>
              ))}
            </nav>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
