// El guardado del panel de apuntes de la clase. Nunca escribe encima de lo que no ha visto. Si el apunte
// guardado cambió (llegó de otro dispositivo, de otra pestaña o de la transcripción), junta las dos versiones.
import { hasWrittenText, mergeOutlineNodes, renameNodes } from '../../engines/outlineMerge';
import type { OutlineNode } from '../../engines/outlineLimits';
import type { DataApi } from '../context';
import { newId } from '../ids';
import type { Outline } from '../schemas/outlines';
import type { User } from '../schemas/people';
import { OutlineConflictError, saveOutline } from './outlines';

/** Lo que el editor sabe del apunte guardado. saveLessonNotes lo va actualizando */
export interface KnownNotes {
  nodes: OutlineNode[];
  updatedAt: string | undefined;
  /** Lo guardado trae líneas que el editor no muestra. Cada guardado las junta en lugar de escribir encima */
  behind: boolean;
  /** ID de la línea en el editor a ID con el que quedó guardada como copia */
  renamed: Map<string, string>;
}

export function knownNotes(outline: Outline): KnownNotes {
  return { nodes: outline.nodes, updatedAt: outline.updatedAt, behind: false, renamed: new Map() };
}

/**
 * Guarda lo que hay en el editor. Devuelve el apunte guardado, o null si no había nada que escribir
 */
export async function saveLessonNotes(
  api: Pick<DataApi, 'repos'>,
  user: Pick<User, 'id'>,
  outlineId: string,
  known: KnownNotes,
  nodes: readonly OutlineNode[],
): Promise<Outline | null> {
  const mine = renameNodes(nodes, known.renamed);
  // Sin nada escrito antes ni ahora no hay qué guardar
  if (!hasWrittenText(known.nodes) && !hasWrittenText(mine)) return null;
  if (!known.behind) {
    try {
      const { outline } = await saveOutline(api, user, {
        outlineId,
        nodes: mine,
        ...(known.updatedAt ? { expectedUpdatedAt: known.updatedAt } : {}),
      });
      known.nodes = mine;
      known.updatedAt = outline.updatedAt;
      return outline;
    } catch (failure) {
      if (!(failure instanceof OutlineConflictError)) throw failure;
    }
  }
  const stored = await api.repos.outlines.get(outlineId);
  if (!stored) throw new Error('No se encontró el apunte');
  const union = mergeOutlineNodes(known.nodes, stored.nodes, mine, newId);
  const { outline } = await saveOutline(api, user, {
    outlineId,
    nodes: union.nodes,
    ...(stored.updatedAt ? { expectedUpdatedAt: stored.updatedAt } : {}),
  });
  for (const [from, to] of known.renamed) {
    const next = union.renamed.get(to);
    if (next) known.renamed.set(from, next);
  }
  for (const [from, to] of union.renamed) known.renamed.set(from, to);
  known.nodes = renameNodes(mine, union.renamed);
  known.updatedAt = outline.updatedAt;
  known.behind = JSON.stringify(union.nodes) !== JSON.stringify(known.nodes);
  return outline;
}
