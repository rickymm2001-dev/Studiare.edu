// La línea del esquema que va sonando, la última con minuto que el video ya pasó en esa parte. Por minuto lo dice cada nota
// con lo que cuelga de ella (activeEntryId). Aquí cada línea lleva su propio minuto a la vista, así que se marca esa línea
import type { LessonMoment, MomentMap } from '@/engines/lessonMoments';
import type { OutlineNode } from '@/engines/outline';

export function soundingLine(
  nodes: readonly OutlineNode[],
  moments: MomentMap | undefined,
  now: LessonMoment | null,
): string | null {
  if (now === null || !moments) return null;
  let found: { id: string; seconds: number } | null = null;
  const pending = [...nodes].reverse();
  for (let node = pending.pop(); node; node = pending.pop()) {
    const at = moments[node.id];
    if (at?.part === now.part && at.seconds <= now.seconds && at.seconds >= (found?.seconds ?? 0)) {
      found = { id: node.id, seconds: at.seconds };
    }
    pending.push(...[...node.children].reverse());
  }
  return found?.id ?? null;
}
