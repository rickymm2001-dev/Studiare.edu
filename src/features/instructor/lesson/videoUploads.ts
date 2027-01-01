// Los videos que se están subiendo desde la clase. Viven aquí, fuera de las pantallas, para que cambiar de clase, volver al
// curso o ir a otra parte del sitio no corte una subida. La clase la mira mientras está a la vista y la vuelve a encontrar al
// regresar. Solo se corta si alguien la cancela, si se cierra o se recarga la página (el navegador pregunta antes) o si la
// sesión termina, y en los dos últimos casos se puede seguir después con el mismo archivo
import { useSyncExternalStore } from 'react';
import { usePreferences } from '@/app/preferences';
import type { InstructorApi } from '@/data/instructor/api';
import type { VideoFailure } from '@/data/instructor/instructorApi';
import { KEEP_UPLOAD } from '@/data/video/uploadMemory';
import type { VideoStatusResult } from '@/data/video/videoStatus';
import type { SwapAction } from '../useVideoSwap';
import { markVideoUploadUnavailable } from '../videoUploadAvailability';

export type UploadOutcome =
  | { kind: 'done' }
  | {
      kind: 'failed';
      reason: VideoFailure;
      /** La cortó quien la subía */
      cancelled: boolean;
      /** El servidor ya la había anotado */
      incomplete: boolean;
    };

export interface VideoUpload {
  lessonId: string;
  part: number;
  file: File;
  sent: number;
  total: number;
  /** sending mientras viaja el archivo, settling mientras el servidor dice en qué va, y ended cuando ya se sabe cómo quedó */
  phase: 'sending' | 'settling' | 'ended';
  /** Se cortó la conexión y se vuelve a intentar sola en esos segundos. Mientras tanto el avance no se mueve. null es que va bien */
  retryIn: number | null;
  /** null mientras sigue */
  outcome: UploadOutcome | null;
  /** Lo que hay que revisar de la duración de la clase si sube bien. null es que se pone sola */
  durationNote: string | null;
  /** Terminó sin nadie en la clase, así que lo que pasó se dice al volver */
  unattended: boolean;
}

/** La clase a la vista. Con ella se pregunta en qué va el video, y así su lista queda al día */
interface Watcher {
  ask: (action?: SwapAction) => Promise<VideoStatusResult>;
  /** Cambió algo que el curso y la clase deben leer otra vez */
  changed: () => void;
  ended: (upload: VideoUpload) => void;
}

const NONE: ReadonlySet<string> = new Set();
let uploads: ReadonlyMap<string, VideoUpload> = new Map();
let running: ReadonlySet<string> = NONE;
/** Los videos que ya llegaron completos en esta visita, por clase. El servidor tarda un momento en enterarse */
let arrived: ReadonlyMap<string, readonly number[]> = new Map();
const NO_PARTS: readonly number[] = [];
const controllers = new Map<string, AbortController>();
const watchers = new Map<string, Watcher>();
const listeners = new Set<() => void>();
/** arrived es que el video llegó completo. Si no, quedó a medias y anotado para seguirlo */
type EndListener = (lessonId: string, arrived: boolean) => void;
const endListeners = new Set<EndListener>();

const warn = (event: BeforeUnloadEvent) => {
  event.preventDefault();
};

function publish(next: ReadonlyMap<string, VideoUpload>): void {
  uploads = next;
  const ids = [...next.values()].filter((u) => u.phase !== 'ended').map((u) => u.lessonId);
  if (ids.length !== running.size || ids.some((id) => !running.has(id))) {
    running = ids.length === 0 ? NONE : new Set(ids);
  }
  // Cerrar o recargar sí la corta. Poner dos veces el mismo aviso no lo repite
  if (running.size > 0) window.addEventListener('beforeunload', warn);
  else window.removeEventListener('beforeunload', warn);
  for (const listener of listeners) listener();
}

function patch(lessonId: string, change: Partial<VideoUpload>): void {
  const now = uploads.get(lessonId);
  if (now) publish(new Map(uploads).set(lessonId, { ...now, ...change }));
}

function drop(lessonId: string): void {
  if (!uploads.has(lessonId)) return;
  const next = new Map(uploads);
  next.delete(lessonId);
  publish(next);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** La subida de una clase, o null si no hay ninguna que contar */
export function useVideoUpload(lessonId: string): VideoUpload | null {
  const read = () => uploads.get(lessonId) ?? null;
  return useSyncExternalStore(subscribe, read, read);
}

/** Las clases que están subiendo un video. El conjunto es el mismo mientras no entre o salga una */
export function useUploadingVideos(): ReadonlySet<string> {
  const read = () => running;
  return useSyncExternalStore(subscribe, read, read);
}

/** Los números de video de la clase que ya llegaron completos en esta visita */
export function useArrivedParts(lessonId: string): readonly number[] {
  const read = () => arrived.get(lessonId) ?? NO_PARTS;
  return useSyncExternalStore(subscribe, read, read);
}

function markArrived(lessonId: string, part: number, now: boolean): void {
  const rest = (arrived.get(lessonId) ?? NO_PARTS).filter((one) => one !== part);
  arrived = new Map(arrived).set(lessonId, now ? [...rest, part] : rest);
}

/** Avisa cuando termina la subida de cualquier clase y el servidor tiene algo nuevo que contar. Devuelve cómo dejar de avisar */
export function onVideoUploadEnded(listener: EndListener): () => void {
  endListeners.add(listener);
  return () => {
    endListeners.delete(listener);
  };
}

/** La clase se puso a la vista. Devuelve cómo soltarla */
export function watchVideoUpload(lessonId: string, watcher: Watcher): () => void {
  watchers.set(lessonId, watcher);
  return () => {
    if (watchers.get(lessonId) === watcher) watchers.delete(lessonId);
    // Lo que ya se dijo no se repite al volver. Se espera un momento por si solo se volvió a montar
    window.setTimeout(() => {
      if (!watchers.has(lessonId) && uploads.get(lessonId)?.phase === 'ended') drop(lessonId);
    }, 0);
  };
}

/** Quita lo que se dijo de la última subida. No toca una que sigue */
export function dismissVideoUpload(lessonId: string): void {
  if (uploads.get(lessonId)?.phase === 'ended') drop(lessonId);
}

export function cancelVideoUpload(lessonId: string): void {
  controllers.get(lessonId)?.abort();
}

export async function startVideoUpload({
  api,
  lessonId,
  part,
  file,
  durationNote,
}: {
  api: Pick<InstructorApi, 'uploadLessonVideo' | 'lessonVideoStatus'>;
  lessonId: string;
  part: number;
  file: File;
  durationNote: string | null;
}): Promise<void> {
  if (running.has(lessonId)) return;
  const controller = new AbortController();
  controllers.set(lessonId, controller);
  markArrived(lessonId, part, false);
  publish(
    new Map(uploads).set(lessonId, {
      lessonId,
      part,
      file,
      sent: 0,
      total: file.size,
      phase: 'sending',
      retryIn: null,
      outcome: null,
      durationNote,
      unattended: false,
    }),
  );
  // Si la sesión termina o entra otra persona en este navegador, la subida no sigue a su nombre
  const owner = usePreferences.getState().sessionUserId;
  const release = usePreferences.subscribe((state) => {
    if (state.sessionUserId !== owner) controller.abort(KEEP_UPLOAD);
  });
  let noted = false;
  const result = await api
    .uploadLessonVideo({
      signal: controller.signal,
      lessonId,
      part,
      // Sin título. Con el nombre de la clase todas las partes se llamaban igual en el reproductor. Vacío, el alumno
      // ve «Parte N», y al cambiar un video el servidor conserva el título que esa parte ya tuviera
      title: '',
      file,
      onProgress: (sent, total) => {
        patch(lessonId, { sent, total, retryIn: null });
        // Desde el primer avance el servidor ya tiene anotada la subida
        if (!noted) watchers.get(lessonId)?.changed();
        noted = true;
      },
      // Sin esto la barra se queda quieta hasta minuto y medio y parece trabada
      onRetry: (waitMs) => {
        patch(lessonId, { retryIn: Math.ceil(waitMs / 1000) });
      },
    })
    .catch(() => ({ ok: false, reason: 'failed', incomplete: false }) as const);
  release();
  controllers.delete(lessonId);

  // La sesión terminó. Queda abierta en el servidor para seguirla con el mismo archivo, y aquí ya no hay a quién decírselo
  if (!result.ok && controller.signal.reason === KEEP_UPLOAD) {
    drop(lessonId);
    return;
  }

  if (result.ok) markArrived(lessonId, part, true);
  patch(lessonId, { phase: 'settling', retryIn: null });
  const ask = (action?: SwapAction): Promise<unknown> =>
    watchers.get(lessonId)?.ask(action) ??
    api.lessonVideoStatus(action ? { lessonId, ...action } : { lessonId }).catch(() => null);
  let outcome: UploadOutcome;
  // Lo que se lee de la clase cambia si llegó el video, si una subida cortada quedó anotada, o si ya se había leído con ella
  let news = result.ok || noted;
  if (result.ok) {
    outcome = { kind: 'done' };
    await ask();
  } else {
    // Si se canceló, la falla puede llegar por otro lado. Para quien la cortó fue una cancelación
    const cancelled = controller.signal.aborted || result.reason === 'aborted';
    outcome = {
      kind: 'failed',
      reason: cancelled ? 'aborted' : result.reason,
      cancelled,
      incomplete: result.incomplete,
    };
    if (result.incomplete) {
      news ||= !cancelled;
      // El archivo no llegó completo y la clase sigue con el video que tenía. Al cancelar también se deja la subida en el
      // servidor. Si se cortó sola se queda anotada, y lo que sigue es volver a subirla
      await ask(cancelled ? { action: 'cancel', part, videoId: result.videoId } : undefined);
    } else if (!cancelled && result.reason === 'not_configured') {
      // No es algo que el instructor pueda arreglar reintentando. El aviso fijo toma el lugar del botón
      markVideoUploadUnavailable();
    }
  }
  const watcher = watchers.get(lessonId);
  patch(lessonId, { phase: 'ended', outcome, unattended: watcher === undefined });
  const ended = uploads.get(lessonId);
  if (watcher && ended) watcher.ended(ended);
  if (!news) return;
  watcher?.changed();
  for (const listener of endListeners) listener(lessonId, result.ok);
}

/** Solo para pruebas. Corta lo que siga y deja la página como recién abierta */
export function resetVideoUploads(): void {
  for (const controller of controllers.values()) controller.abort(KEEP_UPLOAD);
  controllers.clear();
  watchers.clear();
  arrived = new Map();
  publish(new Map());
}
