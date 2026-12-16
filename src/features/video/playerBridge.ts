// Puente mínimo con el protocolo Player.js del reproductor incrustado de Bunny (C1, 4.1 del plan de pregrado).
// Bunny anuncia compatibilidad con Player.js (documentación de Playback API), y el protocolo es un intercambio de
// mensajes con window.postMessage entre la página y el marco. Aquí se habla ese protocolo directo, sin cargar el
// script de assets.mediadelivery.net, para no abrir script-src a un tercero. Los mensajes
//   página al marco  {"context":"player.js","version":"0.0.11","method":"addEventListener","value":"timeupdate","listener":"timeupdate"}
//   marco a página   {"context":"player.js","version":"0.0.11","event":"ready"} y {"event":"timeupdate","value":{"seconds":12.3,"duration":600},"listener":"timeupdate"}
// salen de la especificación de Player.js y de la documentación de Bunny. Que el reproductor del plan básico los
// mande así NO está verificado con una cuenta real (docs/VIDEO.md, lista del día 1)
import { BUNNY_PLAYER_ORIGIN } from '@/config/csp';

const CONTEXT = 'player.js';
const VERSION = '0.0.11';
const EVENTS = ['play', 'pause', 'ended', 'timeupdate', 'seeked'] as const;

export type BridgeEvent =
  | { type: 'ready' }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'ended' }
  | { type: 'seeked' }
  | { type: 'timeupdate'; seconds: number; duration: number };

export interface PlayerBridge {
  /** Salta a un segundo del video */
  seek: (seconds: number) => void;
  /** Arranca el video. Lo usa el botón de play de Studiare que va encima del marco */
  play: () => void;
  pause: () => void;
  /** Velocidad y sonido. Solo los tiene YouTube, que usa los controles de Studiare */
  setRate?: (rate: number) => void;
  setMuted?: (muted: boolean) => void;
  destroy: () => void;
}

/** Lee un mensaje del marco. null si no es del protocolo, para ignorar todo lo demás */
export function parseBridgeMessage(raw: unknown): BridgeEvent | null {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (data === null || typeof data !== 'object') return null;
  const message = data as { context?: unknown; event?: unknown; value?: unknown };
  if (message.context !== CONTEXT || typeof message.event !== 'string') return null;
  switch (message.event) {
    case 'ready':
    case 'play':
    case 'pause':
    case 'ended':
    case 'seeked':
      return { type: message.event };
    case 'timeupdate': {
      const value = message.value as { seconds?: unknown; duration?: unknown } | null | undefined;
      const seconds = value?.seconds;
      const duration = value?.duration;
      if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
      return {
        type: 'timeupdate',
        seconds,
        duration: typeof duration === 'number' && Number.isFinite(duration) ? duration : 0,
      };
    }
    default:
      return null;
  }
}

/**
 * Escucha los mensajes de un marco. Solo cuentan los que vienen de la ventana de ese marco y del origen del
 * reproductor de Bunny. Al llegar ready se suscribe a los eventos
 */
export function connectPlayerBridge(
  frame: HTMLIFrameElement,
  onEvent: (event: BridgeEvent) => void,
  win: Window = window,
  origin: string = BUNNY_PLAYER_ORIGIN,
): PlayerBridge {
  const send = (payload: Record<string, unknown>) => {
    frame.contentWindow?.postMessage(
      JSON.stringify({ context: CONTEXT, version: VERSION, ...payload }),
      origin,
    );
  };
  const listener = (message: MessageEvent) => {
    if (message.source !== frame.contentWindow || message.origin !== origin) return;
    const event = parseBridgeMessage(message.data);
    if (!event) return;
    if (event.type === 'ready') {
      for (const name of EVENTS) send({ method: 'addEventListener', value: name, listener: name });
    }
    onEvent(event);
  };
  win.addEventListener('message', listener);
  return {
    seek: (seconds) => {
      send({ method: 'setCurrentTime', value: Math.max(0, seconds) });
    },
    play: () => {
      send({ method: 'play' });
    },
    pause: () => {
      send({ method: 'pause' });
    },
    destroy: () => {
      win.removeEventListener('message', listener);
    },
  };
}
