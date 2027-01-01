// Cuándo se vale mostrar el aviso para invitar. «Ahora no» lo quita 30 días de todas las pantallas, y el renglón sale a lo
// más una vez por semana. Se guarda por cuenta en este navegador y se va al cerrar sesión (localDrafts.ts). Sin
// almacenamiento el aviso se muestra
import { z } from 'zod';
import { NUDGE_STORAGE_KEY } from './nudgeKey';

/** card es la tarjeta de Inicio y line el renglón que va al final de otra cosa, como una sesión de repaso */
export type NudgeVariant = 'card' | 'line';

const DAY_MS = 24 * 60 * 60 * 1000;
export const DISMISS_MS = 30 * DAY_MS;
export const LINE_EVERY_MS = 7 * DAY_MS;

const StoreSchema = z.record(
  z.string(),
  z.object({ hiddenUntil: z.number().optional(), lineAt: z.number().optional() }),
);
type NudgeRecord = z.infer<typeof StoreSchema>;

function read(): NudgeRecord {
  try {
    const raw = window.localStorage.getItem(NUDGE_STORAGE_KEY);
    return raw ? (StoreSchema.safeParse(JSON.parse(raw)).data ?? {}) : {};
  } catch {
    return {};
  }
}

function patch(accountId: string, change: NudgeRecord[string]): void {
  const all = read();
  try {
    window.localStorage.setItem(
      NUDGE_STORAGE_KEY,
      JSON.stringify({ ...all, [accountId]: { ...all[accountId], ...change } }),
    );
  } catch {
    // Sin almacenamiento solo se pierde el descanso del aviso
  }
}

export function canShowNudge(accountId: string, variant: NudgeVariant, now: number): boolean {
  const mine = read()[accountId];
  if (!mine) return true;
  if ((mine.hiddenUntil ?? 0) > now) return false;
  return variant !== 'line' || now - (mine.lineAt ?? 0) >= LINE_EVERY_MS;
}

/** El alumno tocó «Ahora no» */
export function dismissNudge(accountId: string, now: number): void {
  patch(accountId, { hiddenUntil: now + DISMISS_MS });
}

/** El renglón ya se vio. El que sigue sale en una semana */
export function markLineShown(accountId: string, now: number): void {
  patch(accountId, { lineAt: now });
}
