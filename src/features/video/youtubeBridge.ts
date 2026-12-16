// Puente mínimo con el reproductor incrustado de YouTube, para que el reloj de la clase funcione también con los
// videos de respaldo en YouTube (hoy son todos). Sin él, Guardar minuto, los saltos desde los apuntes y la
// transcripción no sirven en esas clases.
//
// Es el mismo intercambio de mensajes que usa por dentro la API de iframe de YouTube (widgetapi), hablado directo
// para no cargar el script de youtube.com y no abrir script-src a un tercero, igual que se hizo con Bunny. Con
// enablejsapi=1 en la dirección del marco
//   página al marco  {"event":"listening","id":"…","channel":"widget"}
//                    {"event":"command","func":"seekTo","args":[90,true],"id":"…","channel":"widget"}
//   marco a página   {"event":"onReady"}, {"event":"infoDelivery","info":{"currentTime":12.3,"duration":600,"playerState":1}}
// El protocolo no está publicado por Google como API estable. Si deja de contestar, el reloj queda apagado como antes
// y la clase sigue funcionando. Referencia https://medium.com/@mihauco/youtube-iframe-api-without-youtube-iframe-api-f0ac5fcf7c74
import { YOUTUBE_PLAYER_ORIGIN } from '@/config/csp';
import type { BridgeEvent, PlayerBridge } from './playerBridge';

/** Estados del reproductor de YouTube que importan aquí */
const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;

/** Agrega a la dirección del marco lo que necesita para hablar con la página. Si no es de YouTube no la toca */
export function withYoutubeApi(embedUrl: string, pageOrigin: string): string {
  try {
    const url = new URL(embedUrl);
    if (url.origin !== YOUTUBE_PLAYER_ORIGIN) return embedUrl;
    url.searchParams.set('enablejsapi', '1');
    // Sin la barra ni el teclado de YouTube. Los controles son los de Studiare, que tapan el marco para que no se
    // pueda abrir el video en YouTube ni copiar su dirección desde la página
    url.searchParams.set('controls', '0');
    url.searchParams.set('disablekb', '1');
    url.searchParams.set('fs', '0');
    url.searchParams.set('rel', '0');
    url.searchParams.set('iv_load_policy', '3');
    if (pageOrigin.startsWith('http')) url.searchParams.set('origin', pageOrigin);
    return url.toString();
  } catch {
    return embedUrl;
  }
}

/**
 * Lee un mensaje del marco de YouTube y lo traduce a los mismos eventos del puente de Bunny. null si no es del
 * protocolo. Un infoDelivery puede traer el tiempo, el estado o los dos
 */
export function parseYoutubeMessage(raw: unknown): BridgeEvent[] | null {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (data === null || typeof data !== 'object') return null;
  const message = data as { event?: unknown; info?: unknown };
  if (message.event === 'onReady') return [{ type: 'ready' }];
  if (message.event === 'onStateChange') return stateEvents(message.info);
  if (message.event !== 'infoDelivery' && message.event !== 'initialDelivery') return null;
  const info = message.info;
  if (info === null || typeof info !== 'object') return [];
  const fields = info as { currentTime?: unknown; duration?: unknown; playerState?: unknown };
  const events: BridgeEvent[] = [];
  if (typeof fields.currentTime === 'number' && Number.isFinite(fields.currentTime)) {
    events.push({
      type: 'timeupdate',
      seconds: Math.max(0, fields.currentTime),
      duration:
        typeof fields.duration === 'number' && Number.isFinite(fields.duration)
          ? fields.duration
          : 0,
    });
  }
  if (fields.playerState !== undefined) events.push(...stateEvents(fields.playerState));
  return events;
}

function stateEvents(state: unknown): BridgeEvent[] {
  if (state === PLAYING) return [{ type: 'play' }];
  if (state === PAUSED) return [{ type: 'pause' }];
  if (state === ENDED) return [{ type: 'ended' }];
  return [];
}

/**
 * Escucha los mensajes del marco de YouTube. Solo cuentan los de la ventana de ese marco y del origen del
 * reproductor. Pide escuchar al cargar el marco y lo repite unos segundos, porque YouTube ignora el aviso que llega
 * antes de que su reproductor esté listo
 */
export function connectYoutubeBridge(
  frame: HTMLIFrameElement,
  onEvent: (event: BridgeEvent) => void,
  win: Window = window,
  origin: string = YOUTUBE_PLAYER_ORIGIN,
): PlayerBridge {
  const id = `studiare-${Math.random().toString(36).slice(2, 10)}`;
  let heard = false;
  let retry = 0;
  const send = (payload: Record<string, unknown>) => {
    frame.contentWindow?.postMessage(JSON.stringify({ ...payload, id, channel: 'widget' }), origin);
  };
  const listen = () => {
    send({ event: 'listening' });
  };
  const listener = (message: MessageEvent) => {
    if (message.source !== frame.contentWindow || message.origin !== origin) return;
    const events = parseYoutubeMessage(message.data);
    if (!events) return;
    if (!heard) {
      heard = true;
      win.clearInterval(retry);
    }
    for (const event of events) onEvent(event);
  };
  win.addEventListener('message', listener);
  frame.addEventListener('load', listen);
  listen();
  // Hasta 20 intentos, uno cada medio segundo, mientras el marco no contesta
  let tries = 0;
  retry = win.setInterval(() => {
    tries += 1;
    if (heard || tries > 20) {
      win.clearInterval(retry);
      return;
    }
    listen();
  }, 500);
  return {
    seek: (seconds) => {
      send({ event: 'command', func: 'seekTo', args: [Math.max(0, seconds), true] });
    },
    play: () => {
      send({ event: 'command', func: 'playVideo', args: [] });
    },
    pause: () => {
      send({ event: 'command', func: 'pauseVideo', args: [] });
    },
    setRate: (rate) => {
      send({ event: 'command', func: 'setPlaybackRate', args: [rate] });
    },
    setMuted: (muted) => {
      send({ event: 'command', func: muted ? 'mute' : 'unMute', args: [] });
    },
    destroy: () => {
      win.clearInterval(retry);
      win.removeEventListener('message', listener);
      frame.removeEventListener('load', listen);
    },
  };
}
