// Repasos deshechos. Deshacer una calificación no borra nada, agrega card_review_undone con el id del repaso. Aquí vive el
// único filtro que quita los repasos deshechos de una bitácora, y quien cuenta repasos, estados o XP pasa por él.
// Entradas, los eventos. Salidas, los mismos sin los repasos deshechos ni el XP que dieron.
// La regla es la del servidor (20270215000006_review_events_v2.sql). Cuenta aunque el deshacer llegue antes que su repaso y
// sin importar el día, deshacer dos veces quita uno solo, nadie deshace el repaso de otra cuenta y solo se deshacen
// repasos de tarjetas, nunca una respuesta a una pregunta
import type { AppEvent } from '@/data/schemas/events';

const keyOf = (userId: string, eventId: string) => `${userId}|${eventId}`;

/**
 * Los eventos que cuentan. Si no hay nada deshecho devuelve la misma lista, así quien la guarda en memoria no recalcula.
 * El evento de deshacer se queda, porque no cuenta por sí solo
 */
export function effectiveEvents(events: AppEvent[]): AppEvent[];
export function effectiveEvents(events: readonly AppEvent[]): readonly AppEvent[];
export function effectiveEvents<T extends readonly AppEvent[]>(events: T): T | AppEvent[] {
  const asked = new Set<string>();
  for (const event of events) {
    if (event.type === 'card_review_undone') asked.add(keyOf(event.userId, event.payload.undoes));
  }
  if (asked.size === 0) return events;
  // Se busca el repaso y no solo su id, porque un id de otra cosa no quita nada, tampoco el XP de una respuesta
  const undone = new Set<string>();
  for (const event of events) {
    if (event.type !== 'card_reviewed') continue;
    const key = keyOf(event.userId, event.id);
    if (asked.has(key)) undone.add(key);
  }
  if (undone.size === 0) return events;
  return events.filter((event) => {
    if (event.type === 'card_reviewed') return !undone.has(keyOf(event.userId, event.id));
    if (event.type !== 'xp_awarded' || event.payload.sourceEventId === null) return true;
    return !undone.has(keyOf(event.userId, event.payload.sourceEventId));
  });
}
