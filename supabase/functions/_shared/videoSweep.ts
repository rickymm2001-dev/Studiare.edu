// La revisión de los videos sin nadie en la página (lesson-video-sweep, docs/VIDEO.md). Cron la llama cada 3 minutos, solo
// si hay algo que revisar (20270207000001_video_sweep.sql). Le pregunta a Bunny por cada subida pendiente y la resuelve con
// las mismas reglas del panel, settlementOf aquí y settle_lesson_video en la base. Nunca da el sí a una duración que no
// cuadra. También borra en Bunny lo que dejó una subida cancelada o fallida que nunca llegó completa
import { asArray, asRecord, asString, json, readJsonRecord } from './http.ts';
import {
  BUNNY_ID,
  LIBRARY_ID,
  askBunny,
  deleteBunnyVideo,
  settlementOf,
  type VideoDeps,
} from './video.ts';

/** Encabezado con la ficha de Cron. La base la compara con video_tick_secret de Vault */
export const VIDEO_TICK_HEADER = 'x-video-tick';
/** Cuántas subidas toma cada vuelta y de cuántas en cuántas le pregunta a Bunny */
export const SWEEP_BATCH = 40;
const SWEEP_PARALLEL = 5;
const WHAT = 'lesson-video-sweep';

export interface VideoSweepDeps extends Pick<VideoDeps, 'env' | 'fetch' | 'log' | 'serviceRpc'> {
  /** Deja que el trabajo siga después de contestar. Sin él se contesta al terminar */
  waitUntil?: (work: Promise<unknown>) => void;
  onError?: (error: unknown) => void;
}

export interface SweepSummary {
  claimed: number;
  live: number;
  review: number;
  failed: number;
  /** Lo que se borró en Bunny */
  cleaned: number;
  /** No se pudo preguntar o guardar. Se vuelve a intentar en otra vuelta */
  errors: number;
}

interface SweepRow {
  job: string;
  kind: 'pending' | 'orphan';
  videoId: string;
  unmeasured: boolean;
  /** Su firma ya venció. Si el archivo no ha llegado, ya no va a llegar */
  abandoned: boolean;
}

function rowsOf(data: unknown): SweepRow[] {
  return asArray(data).flatMap((entry): SweepRow[] => {
    const row = asRecord(entry);
    const job = asString(row.job);
    const videoId = asString(row.video_id);
    const { kind } = row;
    if (job === null || videoId === null || !BUNNY_ID.test(videoId)) return [];
    if (kind !== 'pending' && kind !== 'orphan') return [];
    return [
      {
        job,
        kind,
        videoId,
        unmeasured: row.status === 'review',
        abandoned: row.abandoned === true,
      },
    ];
  });
}

async function sweepOne(
  deps: VideoSweepDeps,
  bunny: { libraryId: string; apiKey: string },
  row: SweepRow,
  summary: SweepSummary,
): Promise<void> {
  const { libraryId, apiKey } = bunny;
  const state = await askBunny(deps, libraryId, apiKey, row.videoId, WHAT);
  if (state.kind === 'unknown') {
    summary.errors += 1;
    return;
  }

  if (row.kind === 'orphan') {
    // Todavía llega algo o se procesa. Se decide en otra vuelta
    if (state.kind === 'processing') return;
    // Un video completo se queda. Solo se borra lo que nunca llegó o lo que Bunny no pudo procesar
    if (state.kind === 'waiting' || state.kind === 'failed') {
      if (!(await deleteBunnyVideo(deps, libraryId, apiKey, row.videoId))) {
        deps.log(`${WHAT}: no se pudo borrar en Bunny lo que dejó una subida`);
        summary.errors += 1;
        return;
      }
      summary.cleaned += 1;
    }
    const noted = await deps.serviceRpc('video_sweep_cleaned', { p_job: row.job });
    if (!noted.ok) summary.errors += 1;
    return;
  }

  const settlement =
    state.kind === 'waiting' && row.abandoned
      ? ({ outcome: 'failed', seconds: null } as const)
      : settlementOf(state, row.unmeasured);
  if (settlement === null) return;
  const done = await deps.serviceRpc('video_sweep_settle', {
    p_job: row.job,
    p_outcome: settlement.outcome,
    p_seconds: settlement.seconds,
  });
  if (!done.ok) {
    deps.log(`${WHAT}: la base respondió ${String(done.status)} ${done.code}`);
    summary.errors += 1;
    return;
  }
  if (done.data === 'live' || done.data === 'review' || done.data === 'failed') {
    summary[done.data] += 1;
  }
}

async function runSweep(
  deps: VideoSweepDeps,
  bunny: { libraryId: string; apiKey: string },
): Promise<SweepSummary> {
  const claimed = await deps.serviceRpc('video_sweep_claim', { p_limit: SWEEP_BATCH });
  if (!claimed.ok) {
    throw new Error(`video_sweep_claim respondió ${String(claimed.status)} ${claimed.code}`);
  }
  const rows = rowsOf(claimed.data);
  const summary: SweepSummary = {
    claimed: rows.length,
    live: 0,
    review: 0,
    failed: 0,
    cleaned: 0,
    errors: 0,
  };
  for (let from = 0; from < rows.length; from += SWEEP_PARALLEL) {
    await Promise.all(
      rows.slice(from, from + SWEEP_PARALLEL).map((row) => sweepOne(deps, bunny, row, summary)),
    );
  }
  deps.log(
    `${WHAT} revisó ${String(summary.claimed)}, puso ${String(summary.live)}, dejó en revisión ${String(summary.review)}, falló ${String(summary.failed)}, limpió ${String(summary.cleaned)}, sin respuesta ${String(summary.errors)}`,
  );
  return summary;
}

export async function handleLessonVideoSweep(
  request: Request,
  deps: VideoSweepDeps,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method' }, 405, {});
  // Solo Cron, con la ficha de Vault. Sin ella no se toca nada
  const token = request.headers.get(VIDEO_TICK_HEADER) ?? '';
  const known = token === '' ? null : await deps.serviceRpc('video_tick_ok', { p_token: token });
  if (known === null || !known.ok || known.data !== true) {
    return json({ error: 'unauthorized' }, 401, {});
  }
  // Lo que Cron manda en el cuerpo no se usa, pero se lee para no dejar la conexión a medias
  await readJsonRecord(request);

  const libraryId = (deps.env.STUDIARE_BUNNY_LIBRARY_ID ?? '').trim();
  const apiKey = (deps.env.STUDIARE_BUNNY_API_KEY ?? '').trim();
  if (apiKey === '' || !LIBRARY_ID.test(libraryId)) {
    deps.log(`${WHAT}: faltan STUDIARE_BUNNY_LIBRARY_ID o STUDIARE_BUNNY_API_KEY`);
    return json({ error: 'not_configured' }, 503, {});
  }

  const work = runSweep(deps, { libraryId, apiKey });
  if (deps.waitUntil) {
    // Cron espera 5 segundos. Se contesta enseguida y se sigue en segundo plano
    deps.waitUntil(
      work.catch((error: unknown) => {
        deps.log(`${WHAT} falló en segundo plano`);
        deps.onError?.(error);
      }),
    );
    return json({ status: 'accepted' }, 202, {});
  }
  return json(await work, 200, {});
}
