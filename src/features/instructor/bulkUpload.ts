// La tanda de Subir varias clases, sin React. Por cada video, en orden y de uno en uno, crea la clase en borrador con la
// duración que se pudo leer del archivo y sube el video como su Video 1. Una clase que no se crea o un video que no sube no
// detiene a los demás, salvo cuando con los demás pasaría lo mismo (la sesión, el permiso o la subida sin configurar).
// Cancelar corta la subida en curso como al salir de la pantalla, así que se puede seguir desde el editor de esa clase con
// el mismo archivo, y las que faltan ya no se crean. Cada cambio se avisa por onState para que la pantalla lo muestre
import type { InstructorApi } from '@/data/instructor/api';
import type { InstructorFailure, VideoFailure } from '@/data/instructor/instructorApi';
import { readKeptUpload } from '@/data/video/uploadMemory';
import { saneLessonSeconds } from '@/engines/courseFacts';
import type { ReadVideoDuration } from './videoFileDuration';

/** Fallas de crear una clase con las que las demás fallarían igual */
const CREATE_STOPS = ['no_session', 'not_instructor', 'not_found'] as const;
/** Fallas de subir un video con las que los demás fallarían igual */
const UPLOAD_STOPS = ['not_configured', 'unauthorized', 'forbidden', 'rate_limited'] as const;

type CreateStop = (typeof CREATE_STOPS)[number];
type UploadStop = (typeof UPLOAD_STOPS)[number];

const isCreateStop = (reason: InstructorFailure): reason is CreateStop =>
  (CREATE_STOPS as readonly string[]).includes(reason);
const isUploadStop = (reason: VideoFailure): reason is UploadStop =>
  (UPLOAD_STOPS as readonly string[]).includes(reason);

/** El video de una clase nueva es su primera parte */
const PART = 1;

/** En qué va cada video de la tanda */
export type BulkRowState =
  | { kind: 'waiting' }
  | { kind: 'creating' }
  | { kind: 'uploading'; lessonId: string; percent: number }
  /** Subió completo. Falta que se procese, y se pone solo en la clase */
  | { kind: 'done'; lessonId: string }
  | { kind: 'createFailed'; reason: InstructorFailure; hint?: string | undefined }
  /** La clase quedó creada sin video. kept es que este navegador guardó la subida cortada para seguirla */
  | { kind: 'uploadFailed'; lessonId: string; reason: VideoFailure; kept: boolean }
  /** Se canceló. Con lessonId la clase alcanzó a crearse y quedó sin video */
  | { kind: 'cancelled'; lessonId: string | null; kept: boolean }
  /** No se creó, porque la tanda se detuvo por una falla que se repetiría */
  | { kind: 'skipped' };

/** Cómo terminó la tanda. done es que llegó al final, aunque alguno haya fallado */
export type BulkEnd = 'done' | 'cancelled' | CreateStop | UploadStop;

export interface BulkItem {
  key: string;
  file: File;
  /** Ya revisado, sin espacios en las orillas y sin pasar del tope */
  title: string;
}

/** Espera la promesa, o se rinde con fallback si se cancela antes */
function unlessAborted<T>(promise: Promise<T>, signal: AbortSignal, fallback: T): Promise<T> {
  if (signal.aborted) return Promise.resolve(fallback);
  return new Promise((resolve) => {
    const stop = () => {
      resolve(fallback);
    };
    signal.addEventListener('abort', stop, { once: true });
    void promise.then((value) => {
      signal.removeEventListener('abort', stop);
      resolve(value);
    });
  });
}

/**
 * Crea las clases y sube sus videos en el orden de items. No lanza. onSettled avisa cada vez que una clase quedó creada y
 * ya no se le sube nada más, para volver a leer el curso
 */
export async function runBulkUpload({
  api,
  blockId,
  items,
  readDuration,
  signal,
  onState,
  onSettled,
}: {
  api: Pick<InstructorApi, 'createLesson' | 'uploadLessonVideo'>;
  blockId: string;
  items: readonly BulkItem[];
  readDuration: ReadVideoDuration;
  /** Cancela la tanda. Para poder seguir la subida cortada se aborta con KEEP_UPLOAD */
  signal: AbortSignal;
  onState: (key: string, state: BulkRowState) => void;
  onSettled: () => void;
}): Promise<BulkEnd> {
  // La duración de cada archivo se lee una vez. La del siguiente se lee mientras sube el actual
  const durations = new Map<number, Promise<number | null>>();
  const durationOf = (index: number): Promise<number | null> => {
    const known = durations.get(index);
    if (known) return known;
    const item = items[index];
    const read = item
      ? readDuration(item.file).then(saneLessonSeconds, () => null)
      : Promise.resolve(null);
    durations.set(index, read);
    return read;
  };

  // Una función y no la propiedad, porque la cancelación llega mientras se espera
  const cancelled = () => signal.aborted;
  let end: BulkEnd = 'done';
  for (const [index, item] of items.entries()) {
    if (end === 'done' && cancelled()) end = 'cancelled';
    if (end !== 'done') {
      onState(
        item.key,
        end === 'cancelled'
          ? { kind: 'cancelled', lessonId: null, kept: false }
          : { kind: 'skipped' },
      );
      continue;
    }
    onState(item.key, { kind: 'creating' });
    const seconds = await unlessAborted(durationOf(index), signal, null);
    if (cancelled()) {
      end = 'cancelled';
      onState(item.key, { kind: 'cancelled', lessonId: null, kept: false });
      continue;
    }
    const created = await api.createLesson(blockId, item.title, '', seconds);
    if (!created.ok) {
      onState(item.key, { kind: 'createFailed', reason: created.reason, hint: created.hint });
      if (isCreateStop(created.reason)) end = created.reason;
      continue;
    }
    const lessonId = created.value;
    if (cancelled()) {
      end = 'cancelled';
      onState(item.key, { kind: 'cancelled', lessonId, kept: false });
      onSettled();
      continue;
    }
    void durationOf(index + 1);
    let percent = 0;
    onState(item.key, { kind: 'uploading', lessonId, percent });
    const result = await api.uploadLessonVideo({
      lessonId,
      part: PART,
      // Sin título, como en el editor de la clase. Vacío, el alumno ve «Parte N» y no el nombre de la clase repetido
      title: '',
      file: item.file,
      signal,
      onProgress: (sent, total) => {
        const now = total > 0 ? Math.round((sent / total) * 100) : 0;
        if (now === percent) return;
        percent = now;
        onState(item.key, { kind: 'uploading', lessonId, percent });
      },
    });
    if (result.ok) {
      onState(item.key, { kind: 'done', lessonId });
      onSettled();
      continue;
    }
    const kept = readKeptUpload(lessonId, PART) !== null;
    if (cancelled() || result.reason === 'aborted') {
      end = 'cancelled';
      onState(item.key, { kind: 'cancelled', lessonId, kept });
    } else {
      onState(item.key, { kind: 'uploadFailed', lessonId, reason: result.reason, kept });
      if (isUploadStop(result.reason)) end = result.reason;
    }
    onSettled();
  }
  return end;
}

/** La cuenta del final. done subió completo, withoutVideo quedó creada sin video y notCreated no se creó por una falla */
export interface BulkTally {
  done: number;
  withoutVideo: number;
  notCreated: number;
}

export function tallyOf(states: Iterable<BulkRowState>): BulkTally {
  const tally: BulkTally = { done: 0, withoutVideo: 0, notCreated: 0 };
  for (const state of states) {
    if (state.kind === 'done') tally.done += 1;
    else if (state.kind === 'uploadFailed') tally.withoutVideo += 1;
    else if (state.kind === 'cancelled' && state.lessonId !== null) tally.withoutVideo += 1;
    else if (state.kind === 'createFailed') tally.notCreated += 1;
  }
  return tally;
}
