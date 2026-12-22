// El trabajo de la mudanza de los videos a Bunny. Lleva la lista, qué archivo le toca a cada video, la fila de subidas de
// una en una con un reintento, y la revisión cada tanto de lo que Bunny sigue procesando. El cambio de cada clase lo hace
// el servidor, y solo cuando el video nuevo ya está listo. Aquí nada toca una clase directamente
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { OpeningFailure } from '@/data/admin/openingTools';
import type { VideoMove, VideoMovesApi } from '@/data/admin/videoMoves';
import { KEEP_UPLOAD } from '@/data/video/uploadMemory';
import type { VideoStatusFailure } from '@/data/video/videoStatus';
import { matchVideoFiles, slotKey, type VideoListRow } from '@/engines/videoMatch';

/** Cada cuánto se pregunta por lo que sigue en proceso, y de cuántas clases a la vez */
export const MOVES_POLL_MS = 30_000;
export const MOVES_PER_CHECK = 10;
const RETRY_DELAY_MS = 5_000;

export type MoveState =
  | 'youtube'
  | 'ready'
  | 'queued'
  | 'uploading'
  | 'uploadFailed'
  | 'rejected'
  | 'processing'
  | 'review'
  | 'failed'
  | 'reverted'
  | 'live';

export interface MoveRow {
  key: string;
  move: VideoMove;
  state: MoveState;
  /** El archivo que se subiría. null si no hay */
  file: File | null;
}

export type MovesLoad =
  | { status: 'loading' }
  | { status: 'failed'; reason: OpeningFailure }
  | { status: 'ready'; moves: VideoMove[] };

/** Cómo terminó la última tanda de subidas */
export type MovesEnd =
  'done' | 'stopped' | 'not_configured' | 'unauthorized' | 'forbidden' | 'rate_limited';

export interface MovesProgress {
  current: number;
  total: number;
  percent: number;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

export function useVideoMoves(api: VideoMovesApi, retryDelay = RETRY_DELAY_MS) {
  const [load, setLoad] = useState<MovesLoad>({ status: 'loading' });
  const [files, setFiles] = useState<readonly File[]>([]);
  const [list, setList] = useState<readonly VideoListRow[]>([]);
  const [byHand, setByHand] = useState<ReadonlyMap<string, File>>(new Map());
  // Lo que pasó en esta página con cada subida. sent es que el archivo llegó completo
  const [uploads, setUploads] = useState<
    ReadonlyMap<string, 'queued' | 'uploading' | 'sent' | 'failed' | 'rejected'>
  >(new Map());
  // Lo que según Bunny no terminó de llegar, por ejemplo de una página que se cerró a media subida
  const [cutShort, setCutShort] = useState<ReadonlySet<string>>(new Set());
  const [progress, setProgress] = useState<MovesProgress | null>(null);
  const [end, setEnd] = useState<MovesEnd | null>(null);
  const [checkFailure, setCheckFailure] = useState<VideoStatusFailure | null>(null);
  const alive = useRef(true);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort(KEEP_UPLOAD);
    };
  }, []);

  const refresh = useCallback(async () => {
    const result = await api.list();
    if (!alive.current) return;
    setLoad((before) =>
      result.ok
        ? { status: 'ready', moves: result.value }
        : // Si ya había lista, una lectura que falla no la quita
          before.status === 'ready'
          ? before
          : { status: 'failed', reason: result.reason },
    );
  }, [api]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const moves = useMemo(() => (load.status === 'ready' ? load.moves : []), [load]);
  const matched = useMemo(
    () =>
      matchVideoFiles(
        files.map((file) => file.name),
        moves,
        list,
      ),
    [files, moves, list],
  );
  const usedFiles = useMemo(() => new Set(matched.values()), [matched]);

  const rows = moves.map((move): MoveRow => {
    const key = slotKey(move);
    const chosen = byHand.get(key) ?? null;
    const index = matched.get(key);
    const file = chosen ?? (index === undefined ? null : (files[index] ?? null));
    const upload = uploads.get(key);
    const state = ((): MoveState => {
      if (upload === 'queued' || upload === 'uploading' || upload === 'rejected') return upload;
      if (upload === 'failed') return 'uploadFailed';
      if (move.job === 'processing') {
        return cutShort.has(key) && upload !== 'sent' ? 'uploadFailed' : 'processing';
      }
      if (move.job === 'review') return 'review';
      if (move.job === 'failed') return 'failed';
      // Lo que alguien regresó a propósito no se vuelve a subir solo porque su archivo está en el montón
      if (move.job === 'reverted') return chosen ? 'ready' : 'reverted';
      if (move.source === 'bunny') return 'live';
      return file ? 'ready' : 'youtube';
    })();
    return { key, move, state, file };
  });
  const ready = rows.filter(
    ({ state, file }) =>
      file !== null && (state === 'ready' || state === 'uploadFailed' || state === 'failed'),
  );

  /** Pregunta por una clase. El servidor hace el cambio si Bunny ya terminó. false es que no vale la pena seguir */
  const checkLesson = useCallback(
    async (lessonId: string): Promise<boolean> => {
      const result = await api.status({ lessonId });
      if (!alive.current) return false;
      if (!result.ok) {
        setCheckFailure(result.reason);
        return false;
      }
      setCheckFailure(null);
      setCutShort((before) => {
        const next = new Set(before);
        for (const { part, state } of result.parts) {
          const key = slotKey({ lessonId, part });
          // failed con la lista en proceso es que Bunny no encuentra el archivo. También se puede volver a subir
          if (state === 'waiting' || state === 'failed') next.add(key);
          else next.delete(key);
        }
        return next;
      });
      return true;
    },
    [api],
  );

  // Lo que sigue en proceso o terminó sin que Bunny dijera cuánto dura, por clase. Se pregunta por unas cuantas cada vez,
  // empezando por donde se quedó
  const processing = [
    ...new Set(
      moves
        .filter(
          ({ job, measuredSeconds }) =>
            job === 'processing' || (job === 'review' && measuredSeconds === null),
        )
        .map((move) => move.lessonId),
    ),
  ];
  const pending = useRef(processing);
  useEffect(() => {
    pending.current = processing;
  });
  const checking = useRef(false);
  const cursor = useRef(0);
  const checkPending = useCallback(async () => {
    const all = pending.current;
    if (checking.current || all.length === 0) return;
    checking.current = true;
    try {
      const size = Math.min(MOVES_PER_CHECK, all.length);
      for (let i = 0; i < size; i += 1) {
        const lessonId = all[(cursor.current + i) % all.length];
        if (lessonId === undefined || !(await checkLesson(lessonId))) break;
      }
      cursor.current += size;
    } finally {
      checking.current = false;
    }
    if (alive.current) await refresh();
  }, [checkLesson, refresh]);
  const moving = processing.length > 0;
  useEffect(() => {
    if (!moving) return;
    void checkPending();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void checkPending();
    }, MOVES_POLL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [moving, checkPending]);

  const mark = (
    key: string,
    value: 'queued' | 'uploading' | 'sent' | 'failed' | 'rejected' | null,
  ) => {
    if (!alive.current) return;
    setUploads((before) => {
      const next = new Map(before);
      if (value === null) next.delete(key);
      else next.set(key, value);
      return next;
    });
  };

  const start = async () => {
    const queue = ready.flatMap(({ key, move, file }) => (file ? [{ key, move, file }] : []));
    if (queue.length === 0 || abort.current) return;
    const controller = new AbortController();
    abort.current = controller;
    const { signal } = controller;
    setEnd(null);
    for (const { key } of queue) mark(key, 'queued');
    let outcome: MovesEnd = 'done';
    for (const [index, { key, move, file }] of queue.entries()) {
      if (signal.aborted) break;
      mark(key, 'uploading');
      const show = (percent: number) => {
        if (alive.current) setProgress({ current: index + 1, total: queue.length, percent });
      };
      const send = () => {
        show(0);
        return api.upload({
          lessonId: move.lessonId,
          part: move.part,
          // Vacío conserva el título que esa parte ya tuviera
          title: '',
          file,
          signal,
          onProgress: (sent, total) => {
            show(total > 0 ? Math.round((sent / total) * 100) : 0);
          },
        });
      };
      let result = await send();
      // failed sigue donde iba. cannot_resume empieza otra vez
      if (!result.ok && ['failed', 'provider', 'cannot_resume'].includes(result.reason)) {
        await sleep(retryDelay);
        if (!controller.signal.aborted) result = await send();
      }
      if (result.ok) {
        mark(key, 'sent');
        await checkLesson(move.lessonId);
        await refresh();
        continue;
      }
      if (result.reason === 'rate_limited') {
        // El tope de subidas por hora. El servidor no anotó nada, así que este video y los demás siguen listos para después
        mark(key, null);
        outcome = 'rate_limited';
        break;
      }
      const rejected = result.reason === 'too_large' || result.reason === 'type';
      mark(key, rejected ? 'rejected' : 'failed');
      if (
        result.reason === 'not_configured' ||
        result.reason === 'unauthorized' ||
        result.reason === 'forbidden'
      ) {
        // Con los demás pasaría lo mismo
        outcome = result.reason;
        break;
      }
    }
    if (controller.signal.aborted) outcome = 'stopped';
    abort.current = null;
    if (!alive.current) return;
    // Lo que no alcanzó su turno vuelve a quedar listo para subir
    setUploads((before) => new Map([...before].filter(([, value]) => value !== 'queued')));
    setProgress(null);
    setEnd(outcome);
    await refresh();
  };

  return {
    load,
    rows,
    ready: ready.length,
    /** Los archivos elegidos que no se ligaron a ninguna clase */
    unmatched: files.filter((_, index) => !usedFiles.has(index)).map((file) => file.name),
    files: files.length,
    progress,
    end,
    checkFailure,
    retryLoad: () => {
      setLoad({ status: 'loading' });
      void refresh();
    },
    addFiles: (chosen: readonly File[]) => {
      setFiles((before) => {
        // Elegir otra vez el mismo archivo no lo repite
        const seen = new Set(before.map((file) => `${file.name}/${String(file.size)}`));
        return [
          ...before,
          ...chosen.filter((file) => !seen.has(`${file.name}/${String(file.size)}`)),
        ];
      });
    },
    setList,
    chooseFor: (key: string, file: File) => {
      if (uploads.get(key) === 'rejected') mark(key, null);
      setByHand((before) => new Map(before).set(key, file));
    },
    start,
    // Lo que iba a medias se puede seguir con el mismo archivo
    stop: () => {
      abort.current?.abort(KEEP_UPLOAD);
    },
    /** Lo que decide una persona sobre un video. null es que salió bien */
    act: async (
      move: VideoMove,
      action: 'confirm' | 'cancel' | 'restore' | 'youtube',
    ): Promise<VideoStatusFailure | null> => {
      const result = await api.status({
        lessonId: move.lessonId,
        action,
        part: move.part,
        job: move.jobId,
      });
      const key = slotKey(move);
      mark(key, null);
      if (alive.current) {
        // El archivo elegido a mano ya cumplió. Regresar al anterior no lo vuelve a poner en la fila
        setByHand((before) => new Map([...before].filter(([item]) => item !== key)));
      }
      await refresh();
      return result.ok ? null : result.reason;
    },
  };
}
