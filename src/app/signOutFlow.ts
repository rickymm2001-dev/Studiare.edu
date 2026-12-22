// El trabajo de cerrar sesión sin dejar datos en el navegador (SEGURIDAD.md, B3). Se baja con un import dinámico, por
// signOutStart.ts. Primero sube lo pendiente, después revisa que no quede nada que solo exista aquí y al final borra.
import type { DataApi } from '@/data/context';
import { hasPendingLocal, type FreshSync } from '@/data/sync/pendingLocal';
import { clearExamState, loadExamState } from '@/features/exam/examStorage';
import { LAST_LESSON_KEY_PREFIX } from '@/features/home/student/lastLesson';
import { DOUBTS_KEY_PREFIX, readDoubts } from '@/features/lesson/doubts';
import { EXAM_DRAFT_PREFIX } from '@/features/partialExam/examDraft';
import { QUIZ_DRAFT_PREFIX } from '@/features/quiz/quizDraftStore';
import { usePreferences } from './preferences';
import { leaveKeepingData, useSignOutPhase } from './signOut';
import { pauseSync, resumeSync, useSyncStatus } from './syncState';

/** Cuánto se espera a la sincronización. Con la red caída nadie debe quedarse esperando para salir */
export const SIGN_OUT_SYNC_TIMEOUT_MS = 8_000;

/**
 * Lo que un alumno dejó a medias y solo vive en el navegador. Las marcas de la racha, lo visto de cada clase y el
 * último resultado se quedan, porque solo llevan ids y fechas y la racha no tiene otra copia
 */
const DRAFT_PREFIXES = [EXAM_DRAFT_PREFIX, QUIZ_DRAFT_PREFIX] as const;

function storedKeys(prefix: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(prefix));
  } catch {
    return [];
  }
}

function removeStored(prefix: string): void {
  for (const key of storedKeys(prefix)) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Almacenamiento bloqueado. No hay nada que quitar
    }
  }
}

/** Sincroniza ya. Devuelve desde cuándo se sabe que todo subió, o null si no se pudo */
async function syncOnce(timeoutMs: number): Promise<FreshSync | null> {
  const { syncNow } = useSyncStatus.getState();
  const userId = usePreferences.getState().sessionUserId;
  if (!syncNow || userId === null) return null;
  const since = new Date().toISOString();
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    syncNow().catch(() => undefined),
    new Promise((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
    }),
  ]);
  clearTimeout(timer);
  const { running, outcome } = useSyncStatus.getState().state;
  return !running && outcome.status === 'ok' && outcome.at >= since ? { userId, since } : null;
}

async function hasDrafts(api: DataApi): Promise<boolean> {
  if (DRAFT_PREFIXES.some((prefix) => storedKeys(prefix).length > 0)) return true;
  const unsent = storedKeys(DOUBTS_KEY_PREFIX).some((key) =>
    readDoubts(key.slice(DOUBTS_KEY_PREFIX.length)).some((doubt) => doubt.sentAt === null),
  );
  if (unsent) return true;
  const users = await api.repos.users.list();
  return users.some((user) => loadExamState(user.id) !== null);
}

/** Hasta cuándo se sabe que todo está en la cuenta. mark es null si la última sincronización no contó */
export interface CloudCheck {
  mark: FreshSync | null;
}

/** Sube lo pendiente. Contesta null si algo solo existe aquí, o hasta cuándo se comprobó que ya se puede borrar */
export async function everythingIsInTheCloud(
  api: DataApi,
  timeoutMs = SIGN_OUT_SYNC_TIMEOUT_MS,
): Promise<CloudCheck | null> {
  // Primero sube lo que se pueda, aunque después haya que avisar de un borrador
  let mark = await syncOnce(timeoutMs);
  if (await hasPendingLocal(api, mark)) {
    if (mark === null) return null;
    // Lo que se guardó mientras corría la sincronización sube en la segunda
    mark = await syncOnce(timeoutMs);
    if (await hasPendingLocal(api, mark)) return null;
  }
  return (await hasDrafts(api)) ? null : { mark };
}

export type WipeResult = 'done' | 'pending' | 'failed';

/**
 * Borra de este navegador los datos de estudio. Con check vuelve a revisar lo pendiente ya en pausa, porque la pausa
 * puede tardar segundos y otra pestaña puede guardar algo. Sin check el alumno ya eligió borrar. Si no se borra, deja
 * seguir a la sincronización. pending va aparte de failed, porque reintentar un borrado fallido ya no revisa
 */
export async function wipeDevice(api: DataApi, check: CloudCheck | null): Promise<WipeResult> {
  const { deleteAllData } = api;
  if (!deleteAllData) return 'done';
  // Una sincronización a medias volvería a llenar la base recién borrada
  await pauseSync();
  if (check !== null) {
    // Ante la duda se avisa
    const late = await Promise.all([hasPendingLocal(api, check.mark), hasDrafts(api)]).catch(() => [
      true,
    ]);
    if (late.includes(true)) {
      resumeSync();
      return 'pending';
    }
  }
  try {
    const users = await api.repos.users.list();
    await deleteAllData();
    for (const { id } of users) clearExamState(id);
  } catch {
    resumeSync();
    return 'failed';
  }
  for (const prefix of [...DRAFT_PREFIXES, DOUBTS_KEY_PREFIX, LAST_LESSON_KEY_PREFIX]) {
    removeStored(prefix);
  }
  return 'done';
}

/**
 * Sincroniza, revisa y, si todo está en la cuenta, borra y cierra. Con erase no revisa, porque el alumno ya eligió
 * borrar. Si algo truena, cierra la sesión sin borrar
 */
export async function runSignOut(api: DataApi, options: { erase?: boolean } = {}): Promise<void> {
  if (useSignOutPhase.getState().phase === 'working') return;
  useSignOutPhase.setState({ phase: 'working' });
  try {
    const erase = options.erase === true;
    const check = erase ? null : await everythingIsInTheCloud(api);
    const result = erase || check !== null ? await wipeDevice(api, check) : 'pending';
    if (result !== 'done') {
      useSignOutPhase.setState({ phase: result });
      return;
    }
  } catch {
    // Cae al cierre de abajo, sin borrar
  }
  leaveKeepingData();
}
