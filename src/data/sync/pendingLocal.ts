// Si en este navegador hay datos de estudio que no están en la nube (SEGURIDAD.md, B3). Se pregunta antes de borrar la
// base al cerrar sesión. La base se borra completa, así que revisa todos los perfiles que tenga. Ante la duda dice que
// sí hay algo pendiente, porque avisar de más no pierde nada.
import { collectSyncable, stampOf } from '@/engines/sync';
import type { DataApi } from '../context';

type Api = Pick<DataApi, 'repos'>;

/**
 * El perfil que se acaba de sincronizar bien y desde cuándo. Todo lo suyo con una fecha anterior a since ya subió. Hace
 * falta porque la marca de agua guardada va siempre unos segundos atrás (SETTLE_MS)
 */
export interface FreshSync {
  userId: string;
  since: string;
}

/** Lo que aún no sube de un perfil. after es la fecha hasta la que se sabe que todo está arriba, o null si nada */
async function hasNewer(
  api: Api,
  userId: string,
  after: { records: string | null; events: string | null; inclusive: boolean },
): Promise<boolean> {
  const { repos } = api;
  const newer = (stamp: string, mark: string | null) =>
    mark === null || (after.inclusive ? stamp >= mark : stamp > mark);
  const stream = repos.events.stream({
    userId,
    ...(after.events === null ? {} : { from: after.events }),
  });
  for await (const event of stream) {
    if (newer(event.at, after.events)) return true;
  }
  const [decks, notes, cards, outlines, layout] = await Promise.all([
    repos.decks.listAll(),
    repos.notes.listAll(),
    repos.cards.listAll(),
    repos.outlines.listAll(),
    repos.widgetLayouts.get(userId),
  ]);
  return collectSyncable({ userId, decks, notes, cards, outlines, layout: layout ?? null }).some(
    (item) => newer(stampOf(item), after.records),
  );
}

export async function hasPendingLocal(api: Api, fresh: FreshSync | null): Promise<boolean> {
  const { repos } = api;
  for (const user of await repos.users.list()) {
    const saved = await repos.syncState.get(user.id);
    const pending = await hasNewer(
      api,
      user.id,
      fresh?.userId === user.id
        ? { records: fresh.since, events: fresh.since, inclusive: true }
        : {
            records: saved?.recordsWatermark ?? null,
            events: saved?.eventsWatermark ?? null,
            inclusive: false,
          },
    );
    if (pending) return true;
    // Los apuntes que el servidor ignoró por el plan solo existen aquí (B8)
    if (saved?.outlinesPending === true) {
      const outlines = await repos.outlines.list();
      if (outlines.some((outline) => outline.ownerId === user.id)) return true;
    }
  }
  // Los borradores de la IA no se sincronizan. Los de plantilla se vuelven a armar solos
  const drafts = await repos.aiArtifacts.list();
  return drafts.some((draft) => draft.status === 'draft' && draft.mode !== 'template');
}
