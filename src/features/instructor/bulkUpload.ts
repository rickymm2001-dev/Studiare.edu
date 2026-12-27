// La tanda de Subir varias clases, sin React. Por cada video, en orden y de uno en uno, crea la clase en borrador con la
// duración que se pudo leer del archivo y sube el video como su Video 1. Una clase que no se crea o un video que no sube no
// detiene a los demás, salvo cuando con los demás pasaría lo mismo (la sesión, el permiso o la subida sin configurar). Si
// al crear una clase no hay conexión, la tanda espera a que regrese y lo vuelve a intentar, y solo se detiene si sigue sin
// conexión después de varios intentos. Antes de cada nuevo intento busca la clase en la unidad, porque la petición pudo
// llegar y solo perderse la respuesta, y así no la crea dos veces. Si el video se corta, avisa que se vuelve a intentar, y
// si la red tarda más de lo que la subida espera sola, espera a que regrese igual que al crear y sigue donde iba. Si la
// red se cae al pedir la subida del video, antes de mandar nada, también espera y la vuelve a pedir en esa clase, y si
// sigue sin respuesta después de varios intentos se detiene igual que al crear. Una
// clase que quedó así sin video se puede volver a intentar después en esa misma clase, sin crear otra, mientras este
// navegador guarde esa subida. Si ya no la guarda o la clase ya no está, se dice en su renglón sin tocarla. Cancelar
// corta la subida en curso como al salir de la pantalla, así que se puede seguir desde el editor de esa clase con el
// mismo archivo, y las que faltan ya no se crean. Cada cambio se avisa por onState para que la pantalla lo muestre
import type { InstructorApi } from '@/data/instructor/api';
import type {
  InstructorFailure,
  InstructorResult,
  VideoFailure,
} from '@/data/instructor/instructorApi';
import { isSameFile, readKeptUpload } from '@/data/video/uploadMemory';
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
  /**
   * No se creó, porque la tanda se detuvo por una falla que se repetiría. Con lessonId es una clase que ya estaba creada y
   * cuyo video ya no se siguió
   */
  | { kind: 'skipped'; lessonId?: string; kept?: boolean }
  /**
   * La clase de una tanda anterior cuyo video ya no se siguió, sin tocar lo que tiene. notKept es que este navegador ya no
   * guarda su subida cortada con ese archivo, por ejemplo porque se terminó desde su editor. Subirlo otra vez empezaría
   * otra subida, que cancela la que haya. gone es que la clase ya no está o ya no se puede editar
   */
  | { kind: 'notResumed'; lessonId: string; why: 'notKept' | 'gone' };

/** Cómo terminó la tanda. done es que llegó al final, aunque alguno haya fallado */
export type BulkEnd = 'done' | 'cancelled' | CreateStop | UploadStop;

export interface BulkItem {
  key: string;
  file: File;
  /** Ya revisado, sin espacios en las orillas y sin pasar del tope */
  title: string;
  /**
   * La clase que ya se creó en una tanda anterior y quedó sin video porque se cortó la red. No se crea otra. Solo se
   * sigue su video donde iba, y solo si este navegador todavía guarda esa subida con el mismo archivo (resumable)
   */
  lessonId?: string | undefined;
}

/**
 * Si este navegador todavía guarda la subida cortada de esa clase con ese mismo archivo, para seguirla donde iba. Sin
 * ella, subir el video empezaría otra subida y el servidor cancelaría la que tenga la clase, aunque ya haya terminado
 */
export function resumable(lessonId: string, file: File): boolean {
  const kept = readKeptUpload(lessonId, PART);
  return kept !== null && isSameFile(kept, file);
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

/** Las clases que tiene la unidad ahora, con su id y su nombre, o por qué no se pudieron leer */
export type LessonsNow = () => Promise<InstructorResult<readonly { id: string; title: string }[]>>;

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
   * La clase con ese nombre que la tanda creó en una petición cuya respuesta se perdió, o null si no está. Una falla es
   * que no se pudo leer la unidad
   */
  const lostCreate = async (title: string): Promise<InstructorResult<string | null>> => {
    const lessons = await lessonsNow();
    if (!lessons.ok) return lessons;
    const key = titleKey(title);
    const found = lessons.value.find(
      (lesson) => !claimed.has(lesson.id) && titleKey(lesson.title) === key,
    );
    return { ok: true, value: found?.id ?? null };
  };

  /**
   * Crea la clase. Sin conexión espera a que regrese y lo vuelve a intentar. La petición que falló pudo llegar a la base y
   * solo perderse la respuesta, o la puerta pudo contestar con una página de error después de crearla, así que antes de
   * cada nuevo intento se busca en la unidad. Si ya está se toma esa y no se crea otra. Si se canceló mientras se leía la
   * unidad ya no se crea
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
      // Ya estaba. Se toma aunque se haya cancelado mientras tanto, porque la clase existe y así se dice en su renglón
      if (lost.ok && lost.value !== null) return { ok: true, value: lost.value };
      if (cancelled()) break;
      if (!lost.ok) {
        // Sin red tampoco se podría crear. Se sigue esperando, sin arriesgar una clase repetida
        if (lost.reason === 'network') continue;
        // Otra falla al leer la unidad es la de esta clase. Si es la sesión, el permiso o el curso, con las demás pasaría
        // lo mismo y la tanda se detiene con ella, en vez de seguir esperando una conexión que no es el problema
        return lost;
      }
      last = await api.createLesson(blockId, item.title, '', seconds);
    }
    return last;
  };

  /** Si este navegador guardó la subida cortada de esa clase, para seguirla donde iba */
  const keptFor = (lessonId: string): boolean => readKeptUpload(lessonId, PART) !== null;

  let end: BulkEnd = 'done';
  for (const [index, item] of items.entries()) {
    // La clase ya creada de una tanda anterior, que solo sigue su video
    const resumed = item.lessonId ?? null;
    if (end === 'done' && cancelled()) end = 'cancelled';
    if (end !== 'done') {
      onState(
        item.key,
        end === 'cancelled'
          ? {
              kind: 'cancelled',
              lessonId: resumed,
              kept: resumed !== null && keptFor(resumed),
            }
          : resumed === null
            ? { kind: 'skipped' }
            : { kind: 'skipped', lessonId: resumed, kept: keptFor(resumed) },
      );
      continue;
    }
    let lessonId: string;
    if (resumed === null) {
      onState(item.key, { kind: 'creating' });
      const seconds = await unlessAborted(durationOf(index), signal, null);
      if (cancelled()) {
        end = 'cancelled';
        onState(item.key, { kind: 'cancelled', lessonId: null, kept: false });
        continue;
      }
      const created = await create(item, seconds);
      if (!created.ok) {
        // Se canceló mientras se esperaba la conexión o se leía la unidad
        if (created.reason === 'network' && cancelled()) {
          end = 'cancelled';
          onState(item.key, { kind: 'cancelled', lessonId: null, kept: false });
          continue;
        }
        onState(item.key, { kind: 'createFailed', reason: created.reason, hint: created.hint });
        if (isCreateStop(created.reason)) end = created.reason;
        continue;
      }
      lessonId = created.value;
      claimed.add(lessonId);
      if (cancelled()) {
        end = 'cancelled';
        onState(item.key, { kind: 'cancelled', lessonId, kept: false });
        onCreated();
        continue;
      }
    } else {
      // Se vuelve a revisar al llegar su turno, porque mientras tanto se pudo terminar desde su editor. Sin la subida
      // guardada no se sube otra vez, que cancelaría la que ya tiene. Se dice en su renglón y las demás siguen
      if (!resumable(resumed, item.file)) {
        onState(item.key, { kind: 'notResumed', lessonId: resumed, why: 'notKept' });
        continue;
      }
      lessonId = resumed;
    }
    void durationOf(index + 1);
    let percent = 0;
    let retrying = false;
    // Primero se dice que sube, así la pantalla ya la marca como ocupada cuando el curso la traiga
    onState(item.key, { kind: 'uploading', lessonId, percent });
    // La que ya estaba no cambia la unidad
    if (resumed === null) onCreated();
    const upload = () =>
      api.uploadLessonVideo({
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
    let result = await upload();
    // La red tardó más de lo que la subida espera sola y la subida quedó guardada. Se espera a que regrese igual que al
    // crear una clase, y se sigue donde iba con el mismo archivo. Lo mismo si la red se cayó al pedir la subida, antes de
    // mandar nada, y entonces se vuelve a pedir. Mientras tanto la clase sigue ocupada y su renglón dice que se vuelve a
    // intentar sola, que es lo que pasa
    for (
      let attempt = 0;
      !result.ok &&
      result.reason === 'failed' &&
      !cancelled() &&
      (keptFor(lessonId) || (!result.incomplete && result.unreachable === true));
      attempt += 1
    ) {
      retrying = true;
      onState(item.key, { kind: 'uploading', lessonId, percent, retryIn: 0 });
      if (!(await waitToRetry(attempt, signal)) || cancelled()) break;
      result = await upload();
    }
    if (result.ok) {
      onState(item.key, { kind: 'done', lessonId });
      continue;
    }
    const kept = keptFor(lessonId);
    if (cancelled() || result.reason === 'aborted') {
      end = 'cancelled';
      onState(item.key, { kind: 'cancelled', lessonId, kept });
    } else if (resumed !== null && result.reason === 'forbidden') {
      // La clase de una tanda anterior se borró o se archivó mientras tanto. Es solo de ella y la tanda no se detiene. Si
      // fuera el permiso sobre el curso, la siguiente clase no se crearía y ahí se detiene con su motivo
      onState(item.key, { kind: 'notResumed', lessonId, why: 'gone' });
    } else {
      onState(item.key, { kind: 'uploadFailed', lessonId, reason: result.reason, kept });
      if (isUploadStop(result.reason)) end = result.reason;
      // Sin respuesta al pedir la subida aun después de esperar la red varias veces. Con las demás pasaría lo mismo, así
      // que la tanda se detiene como al crear una clase, en vez de crear las que faltan sin video
      else if (!result.incomplete && result.unreachable === true) end = 'network';
    }
  }
  return end;
}

/**
 * Si el renglón se puede volver a intentar con su mismo archivo. Lo que no se creó, y la clase que quedó sin video porque
 * se cortó la red con la subida guardada, que se sigue en esa misma clase (createdLesson dice cuál)
 */
export const retryable = (state: BulkRowState | undefined): boolean =>
  state?.kind === 'createFailed' ||
  state?.kind === 'skipped' ||
  (state?.kind === 'cancelled' && state.lessonId === null) ||
  (state?.kind === 'uploadFailed' && state.reason === 'failed' && state.kept);

/** La clase que dejó el renglón, si alcanzó a crearse */
export function createdLesson(state: BulkRowState | undefined): string | null {
  switch (state?.kind) {
    case 'uploading':
    case 'done':
    case 'uploadFailed':
    case 'cancelled':
      return state.lessonId;
    case 'skipped':
      return state.lessonId ?? null;
    // La que ya no está no se puede abrir
    case 'notResumed':
      return state.why === 'gone' ? null : state.lessonId;
    default:
      return null;
  }
}

/**
 * La cuenta del final. done subió completo, withoutVideo quedó creada sin video, notCreated no se creó por una falla y
 * notResumed es una clase de una tanda anterior cuyo video ya no se siguió
 */
export interface BulkTally {
  done: number;
  withoutVideo: number;
  notCreated: number;
  notResumed: number;
}

export function tallyOf(states: Iterable<BulkRowState>): BulkTally {
  const tally: BulkTally = { done: 0, withoutVideo: 0, notCreated: 0, notResumed: 0 };
  for (const state of states) {
    if (state.kind === 'done') tally.done += 1;
    else if (state.kind === 'uploadFailed') tally.withoutVideo += 1;
    else if (state.kind === 'cancelled' && state.lessonId !== null) tally.withoutVideo += 1;
    else if (state.kind === 'skipped' && state.lessonId !== undefined) tally.withoutVideo += 1;
    else if (state.kind === 'createFailed') tally.notCreated += 1;
    else if (state.kind === 'notResumed') tally.notResumed += 1;
  }
  return tally;
}
