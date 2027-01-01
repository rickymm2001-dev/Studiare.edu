// Bitácora del alumno en orden de tiempo, reactiva. Las pantallas derivan todo de aquí, así que ya viene sin los repasos
// deshechos ni la XP que dieron. La exportación lee la completa
import { useRepositories } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import type { AppEvent } from '@/data/schemas/events';
import { effectiveEvents } from '@/engines/reviewUndo';

export function useUserEvents(userId: string): AppEvent[] | undefined {
  const repos = useRepositories();
  return useLiveData(
    async () => effectiveEvents(await repos.events.query({ userId })),
    [repos, userId],
  );
}
