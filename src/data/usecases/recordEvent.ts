// Caso de uso base de toda acción del alumno. Agrega el evento a la bitácora y actualiza las
// cachés derivadas en la misma transacción, así nunca quedan desfasadas (PLAN.md 2.2).
import { isFeatureEnabled } from '@/config/featureFlags';
import type { DataApi } from '../context';
import type { EnarmDb } from '../db/database';
import { applyDerivations, derivationTables } from '../derive/derivations';
import type { EventRepo } from '../repos/types';
import type { AppEvent, EventOf } from '../schemas/events';

/** Guarda sin mirar banderas, porque por aquí entra también lo que baja de la nube (runSync.ts) */
export async function recordEvent(
  db: EnarmDb,
  events: EventRepo,
  event: AppEvent,
): Promise<AppEvent> {
  return db.transaction('rw', [db.events, ...derivationTables(db)], async () => {
    const stored = await events.append(event);
    await applyDerivations(db, stored);
    return stored;
  });
}

/**
 * Guarda lo que el alumno hace en esta página con un evento de la versión 2, que es deshacer un repaso o cambiar
 * el estado de un mazo. Esos eventos pausan la bajada de las páginas que no se han actualizado, así que con
 * reviewEventsV2 apagada no se guardan, aunque una pantalla los pida. La regla es solo para lo que se escribe aquí.
 * Rechazar uno que ya está en la nube dejaría al dispositivo sin sincronizar
 */
export async function recordV2Event(
  api: Pick<DataApi, 'recordEvent'>,
  event: EventOf<'card_review_undone' | 'deck_state_changed'>,
): Promise<AppEvent> {
  if (!isFeatureEnabled('reviewEventsV2')) {
    throw new Error(`El evento ${event.type} no se guarda con reviewEventsV2 apagada`);
  }
  return api.recordEvent(event);
}

/**
 * Registra un evento con ID fijo sin duplicarlo. Si ya estaba en la bitácora, porque un intento
 * anterior se cortó después de guardarlo, devuelve el que quedó guardado y no toca nada más. La
 * transacción de recordEvent se deshace sola cuando el ID ya existe, así las cachés no se cuentan
 * dos veces. Solo agrega, nunca edita
 */
export async function recordEventOnce(
  api: Pick<DataApi, 'repos' | 'recordEvent'>,
  event: AppEvent,
): Promise<AppEvent> {
  try {
    return await api.recordEvent(event);
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'ConstraintError') throw error;
    // Los eventos de ese milisegundo son pocos, así que la consulta es chica
    const stored = (
      await api.repos.events.query({ userId: event.userId, from: event.at, to: event.at })
    ).find((candidate) => candidate.id === event.id);
    if (!stored) throw error;
    return stored;
  }
}
