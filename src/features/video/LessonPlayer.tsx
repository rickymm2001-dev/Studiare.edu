// Reproductor de las clases en video (C1, 4.1 del plan de pregrado). Pide a lesson-playback la dirección firmada
// y la pone en un marco de Bunny. Encima del marco, dentro del mismo contenedor, va la marca de agua con el correo
// del alumno. La pantalla completa es del contenedor y no del marco, así la marca no
// desaparece al agrandar. Estados de cargando, sin acceso y error. La página de clase (C2) lo usa con el id de la
// clase y nada más. Sin acceso, el navegador no recibe el id del video, solo la razón.
// Contra la captura casual (17 de diciembre de 2026, pedido de Ricardo) el contenedor se tapa con una capa negra
// cuando el alumno usa un atajo de captura (useCaptureShield), no abre el menú del clic derecho, no se deja
// arrastrar ni seleccionar, no se imprime, y el marco no puede abrir la ventana flotante. Nada de eso impide grabar
// la pantalla con otro programa o con otro dispositivo. Para eso está la marca con el correo
import { Maximize2, Minimize2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getCloud } from '@/data/cloud/client';
import {
  fetchPlayback,
  sendProgress,
  type PlaybackFailure,
  type PlaybackResult,
  type Playback,
  type ProgressInput,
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
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Badge } from '@/ui/components/badge';
import { PlayMark } from '@/ui/components/play-mark';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { recordLocalWatch, readLocalWatch } from './localWatch';
import { connectPlayerBridge, type BridgeEvent, type PlayerBridge } from './playerBridge';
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
  /** Cómo se guarda el progreso. Por omisión, la función lesson-progress */
  report?: (input: ProgressInput) => Promise<boolean>;
  /** Demostración. En lugar del marco se pinta un cuadro con su etiqueta, para ver la marca y la pantalla completa */
  demo?: boolean;
  /** Quien ve la clase. Con YouTube, dónde iba se guarda en este dispositivo con este id. Vacío no guarda nada */
  viewerId?: string;
  className?: string;
}

type View =
  | { status: 'loading' }
  | { status: 'error'; reason: PlaybackFailure }
  | { status: 'tampered' }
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

async function defaultReport(input: ProgressInput): Promise<boolean> {
  const cloud = getCloud();
  return cloud ? sendProgress(cloud, input) : false;
}

export function LessonPlayer({
  lessonId,
  part = 1,
  onPartChange,
  load = defaultLoad,
  report = defaultReport,
  demo = false,
  viewerId = '',
  className,
}: LessonPlayerProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [tamperedKey, setTamperedKey] = useState<string | null>(null);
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
  const onCoverPlay = () => {
    showCover(null);
    bridgeRef.current?.play();
  };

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
      void reportRef.current({
        keepalive: closing,
        lessonId,
        part,
        position: result.position,
        delta: result.delta,
        duration: durationRef.current,
      });
    },
    [lessonId, part, demo],
  );

  // Con YouTube lo visto se guarda también en este dispositivo, que es el respaldo cuando el servidor todavía no
  // cuenta. viewerId va en una referencia para no reconectar
  const viewerRef = useRef(viewerId);
  useEffect(() => {
    viewerRef.current = viewerId;
  }, [viewerId]);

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
      const tracking = current.progressTracking;
      stateRef.current = initialWatchState(current.resumeSeconds);
      durationRef.current = duration;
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
            const pending = pendingSeekRef.current;
            if (pending?.part === current.part) {
              pendingSeekRef.current = null;
              resumed = true;
              jumpTo(pending.seconds);
            }
            break;
          }
          case 'play': {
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
    [lessonId, clockSource, followCover, send],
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
    const flushNow = (closing = false) => {
      if (!tracking) return;
      const result = flush(stateRef.current);
      stateRef.current = result.state;
      send(result.report, closing);
    };
    const bridge: PlayerBridge = connectPlayerBridge(frame, (event) => {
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
          if (!tracking) break;
          if (event.duration > 0) durationRef.current = Math.floor(event.duration);
          const result = onTimeUpdate(stateRef.current, event.seconds, durationRef.current || null);
          stateRef.current = result.state;
          send(result.report);
          break;
        }
        case 'pause':
        case 'ended':
        case 'seeked':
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
      bridgeRef.current = null;
      bridge.destroy();
      detach?.();
      clockSource?.clear();
      flushNow(true);
    };
  }, [playback, send, demo, clockSource, connectYoutube, followCover]);

  const frameCanShow = playback !== null;
  // Con YouTube el botón de Studiare tapa por completo el marco antes de empezar y al terminar, y en pausa tapa
  // arriba el título y abajo los botones, para que no se vea Mirar en YouTube ni lleve a su sitio
  const youtubeFrame = playback !== null && (playback.mode === 'youtube' || playback.fallback);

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
          view.reason === 'device'
            ? {
                onRetry: () => {
                  setReload((value) => value + 1);
                },
              }
            : {})}
        />
      ) : null}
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
            className={cn(
              'group/player relative w-full overflow-hidden bg-black select-none',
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
                onPlay={onCoverPlay}
                onPause={() => bridgeRef.current?.pause()}
                onSeek={(seconds) => {
                  setYoutubeClock((before) => ({ ...before, seconds }));
                  bridgeRef.current?.seek(seconds);
                }}
                onRate={(rate) => bridgeRef.current?.setRate?.(rate)}
                onMuted={(muted) => bridgeRef.current?.setMuted?.(muted)}
              />
            ) : null}
            <WatermarkOverlay email={playback.watermark.email} code={playback.watermark.code} />
            <button
              type="button"
              onClick={fullscreen.toggle}
              aria-pressed={fullscreen.active}
              aria-label={fullscreen.active ? text.fullscreen.exit : text.fullscreen.enter}
              className="absolute top-2 right-2 z-20 flex size-9 items-center justify-center rounded-full bg-black/50 text-white opacity-70 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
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

          {demo ? <p className="text-sm text-fg-muted">{text.demo.notice}</p> : null}
          {playback.fallback ? (
            <p className="text-sm text-fg-muted">{text.fallbackNotice}</p>
          ) : null}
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
