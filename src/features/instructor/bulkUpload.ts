// La tanda de Subir varias clases, sin React. Por cada video, en orden y de uno en uno, crea la clase en borrador con la
// duración que se pudo leer del archivo y sube el video como su Video 1. Una clase que no se crea o un video que no sube no
// detiene a los demás, salvo cuando con los demás pasaría lo mismo (la sesión, el permiso o la subida sin configurar). Si
// al crear una clase no hay conexión, la tanda espera a que regrese y lo vuelve a intentar, y solo se detiene si sigue sin
// conexión después de varios intentos. Antes de cada nuevo intento busca la clase en la unidad, porque la petición pudo
// llegar y solo perderse la respuesta, y así no la crea dos veces. Si el video se corta, avisa que se vuelve a intentar.
// Cancelar corta la subida en curso como al salir de la pantalla, así que se puede seguir desde el editor de esa clase con
// el mismo archivo, y las que faltan ya no se crean. Cada cambio se avisa por onState para que la pantalla lo muestre
import type { InstructorApi } from '@/data/instructor/api';
import type {
  InstructorFailure,
  InstructorResult,
  VideoFailure,
} from '@/data/instructor/instructorApi';
import { readKeptUpload } from '@/data/video/uploadMemory';
import { saneLessonSeconds } from '@/engines/courseFacts';
import { titleKey } from './bulkLessons';
import type { ReadVideoDuration } from './videoFileDuration';

/**
 * Fallas de crear una clase con las que las demás fallarían igual. network solo después de esperar a que regrese la
 * conexión y volver a intentar (waitToRetry), porque un corte de unos minutos no debe tirar una tanda de horas
 */
const CREATE_STOPS = ['no_session', 'not_instructor', 'not_found', 'network'] as const;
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
  /** No hubo conexión al crear la clase. Se espera a que regrese para volver a intentar */
  | { kind: 'offline' }
  /**
   * Sube el video. retryIn es que se cortó la conexión y se vuelve a intentar sola en esos segundos. Mientras tanto el
   * avance no se mueve
   */
  | { kind: 'uploading'; lessonId: string; percent: number; retryIn?: number }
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

/**
 * Cuánto se espera antes de cada nuevo intento de crear una clase cuando no hubo conexión, contado desde que el navegador
 * vuelve a tener red. Unos cuatro minutos en total. Mientras el navegador dice que no hay red se espera sin límite, como
 * una pausa, y Cancelar todo la corta
 */
const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000, 120_000];

/** Espera a que el navegador tenga red. Sigue de inmediato si ya la tiene o si se cancela */
function online(signal: AbortSignal): Promise<void> {
  if (signal.aborted || navigator.onLine) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      window.removeEventListener('online', done);
      signal.removeEventListener('abort', done);
      resolve();
    };
    window.addEventListener('online', done);
    signal.addEventListener('abort', done, { once: true });
  });
}

/** Espera ms, o menos si se cancela */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    function stop() {
      clearTimeout(timer);
      resolve();
    }
    signal.addEventListener('abort', stop, { once: true });
  });
}

/**
 * Antes del intento attempt (desde 0) de volver a crear una clase sin conexión. Espera la red y un rato. false es que ya
 * no vale la pena seguir intentando
 */
export type WaitToRetry = (attempt: number, signal: AbortSignal) => Promise<boolean>;

export const waitForConnection: WaitToRetry = async (attempt, signal) => {
  const delay = RETRY_DELAYS_MS[attempt];
  if (delay === undefined) return false;
  await online(signal);
  await pause(delay, signal);
  return !signal.aborted;
};

/** Las clases que tiene la unidad ahora, con su id y su nombre. null si no se pudo leer */
export type LessonsNow = () => Promise<readonly { id: string; title: string }[] | null>;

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
 * Crea las clases y sube sus videos en el orden de items. No lanza. onCreated avisa en cuanto una clase queda creada, antes
 * de subir su video, para volver a leer el curso. Así la unidad la trae mientras sube y reordenar la unidad manda la lista
 * completa, que es la única que acepta la base
 */
export async function runBulkUpload({
  api,
  blockId,
  items,
  knownLessons,
  lessonsNow,
  readDuration,
  signal,
  onState,
  onCreated,
  waitToRetry = waitForConnection,
}: {
  api: Pick<InstructorApi, 'createLesson' | 'uploadLessonVideo'>;
  blockId: string;
  items: readonly BulkItem[];
  /** Los ids de las clases que ya tenía la unidad al empezar. Ninguna de ellas es una que creó la tanda */
  knownLessons: readonly string[];
  /** Lee las clases de la unidad, para saber si una petición que se cortó alcanzó a crear la clase */
  lessonsNow: LessonsNow;
  readDuration: ReadVideoDuration;
  /** Cancela la tanda. Para poder seguir la subida cortada se aborta con KEEP_UPLOAD */
  signal: AbortSignal;
  onState: (key: string, state: BulkRowState) => void;
  onCreated: () => void;
  /** Solo cambia en pruebas */
  waitToRetry?: WaitToRetry;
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

  // Las clases que no puede haber creado la tanda en una petición cortada. Las que ya estaban y las que ya son suyas
  const claimed = new Set(knownLessons);

  /**
   * La clase con ese nombre que la tanda creó en una petición cuya respuesta se perdió, en found. found es null si no
   * está. Sin respuesta es que no se pudo leer la unidad
   */
  const lostCreate = async (title: string): Promise<{ found: string | null } | null> => {
    const lessons = await lessonsNow();
    if (lessons === null) return null;
    const key = titleKey(title);
    const found = lessons.find(
      (lesson) => !claimed.has(lesson.id) && titleKey(lesson.title) === key,
    );
    return { found: found?.id ?? null };
  };

  /**
   * Crea la clase. Sin conexión espera a que regrese y lo vuelve a intentar. La petición que falló pudo llegar a la base y
   * solo perderse la respuesta, o la puerta pudo contestar con una página de error después de crearla, así que antes de
   * cada nuevo intento se busca en la unidad. Si ya está se toma esa y no se crea otra
   */
  const create = async (
    item: BulkItem,
    seconds: number | null,
  ): Promise<InstructorResult<string>> => {
    let last = await api.createLesson(blockId, item.title, '', seconds);
    for (let attempt = 0; !last.ok && last.reason === 'network' && !cancelled(); attempt += 1) {
      onState(item.key, { kind: 'offline' });
      if (!(await waitToRetry(attempt, signal)) || cancelled()) break;
      onState(item.key, { kind: 'creating' });
      const lost = await lostCreate(item.title);
      // Sin poder leer la unidad tampoco se podría crear. Se sigue esperando, sin arriesgar una clase repetida
      if (lost === null) continue;
      if (lost.found !== null) return { ok: true, value: lost.found };
      last = await api.createLesson(blockId, item.title, '', seconds);
    }
    return last;
  };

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
    const created = await create(item, seconds);
    if (!created.ok) {
      // Se canceló mientras se esperaba la conexión
      if (created.reason === 'network' && cancelled()) {
        end = 'cancelled';
        onState(item.key, { kind: 'cancelled', lessonId: null, kept: false });
        continue;
      }
      onState(item.key, { kind: 'createFailed', reason: created.reason, hint: created.hint });
      if (isCreateStop(created.reason)) end = created.reason;
      continue;
    }
    const lessonId = created.value;
    claimed.add(lessonId);
    if (cancelled()) {
      end = 'cancelled';
      onState(item.key, { kind: 'cancelled', lessonId, kept: false });
      onCreated();
      continue;
    }
    void durationOf(index + 1);
    let percent = 0;
    let retrying = false;
    // Primero se dice que sube, así la pantalla ya la marca como ocupada cuando el curso la traiga
    onState(item.key, { kind: 'uploading', lessonId, percent });
    onCreated();
    const result = await api.uploadLessonVideo({
      lessonId,
      part: PART,
      // Sin título, como en el editor de la clase. Vacío, el alumno ve «Parte N» y no el nombre de la clase repetido
      title: '',
      file: item.file,
      signal,
      onProgress: (sent, total) => {
        const now = total > 0 ? Math.round((sent / total) * 100) : 0;
        if (now === percent && !retrying) return;
        percent = now;
        retrying = false;
        onState(item.key, { kind: 'uploading', lessonId, percent });
      },
      // Se cortó. Se dice que se vuelve a intentar sola, para que no parezca trabada y nadie cierre la página
      onRetry: (waitMs) => {
        retrying = true;
        onState(item.key, {
          kind: 'uploading',
          lessonId,
          percent,
          retryIn: Math.ceil(waitMs / 1000),
        });
      },
    });
    if (result.ok) {
      onState(item.key, { kind: 'done', lessonId });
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
  }
  return end;
}

/** Si el renglón quedó sin clase y se puede volver a intentar con su mismo archivo */
export const retryable = (state: BulkRowState | undefined): boolean =>
  state?.kind === 'createFailed' ||
  state?.kind === 'skipped' ||
  (state?.kind === 'cancelled' && state.lessonId === null);

/** La clase que dejó el renglón, si alcanzó a crearse */
export function createdLesson(state: BulkRowState | undefined): string | null {
  switch (state?.kind) {
    case 'uploading':
    case 'done':
    case 'uploadFailed':
    case 'cancelled':
      return state.lessonId;
    default:
      return null;
  }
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
