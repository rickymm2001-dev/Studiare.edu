// El apunte de la clase mientras está abierto. Una sola copia de lo escrito para sus dos vistas, el esquema y por minuto,
// con su guardado automático y los minutos de sus líneas. Las vistas solo dicen qué cambió
//   - change es del editor del esquema. Guarda al dejar de escribir y no vuelve a pintar nada, porque ahí manda el editor
//   - commit es de la vista por minuto. Cada nota que se agrega, cambia o quita se guarda al momento
//   - Los minutos viven en Outline.moments, que ya se sincroniza. Un minuto solo se queda en una línea que ya está guardada,
//     así que se anotan en stamps y se escriben justo después del apunte, en la misma fila
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDataApi } from '@/data/context';
import type { Outline } from '@/data/schemas/outlines';
import { knownNotes, saveLessonNotes } from '@/data/usecases/lessonNotes';
import { setMoment } from '@/data/usecases/lessonStudy';
import { withMoment, type LessonMoment, type MomentMap } from '@/engines/lessonMoments';
import {
  arrivedLineIds,
  findLine,
  momentChanges,
  newlyWrittenLine,
  writtenLineIds,
  type NotesAt,
} from '@/engines/lessonTimeline';
import type { OutlineNode } from '@/engines/outline';
import { useOutlineAutosave } from '../outlines/useOutlineAutosave';

export function useLessonOutline(outline: Outline, userId: string) {
  const { repos } = useDataApi();
  const api = useMemo(() => ({ repos }), [repos]);
  // Lo último escrito, aunque todavía no se guarde. Se lee al tocar algo, nunca al pintar
  const latest = useRef<NotesAt>({ nodes: outline.nodes, moments: outline.moments });
  // Lo que pinta la vista por minuto
  const [nodes, setNodes] = useState<readonly OutlineNode[]>(outline.nodes);
  const [moments, setMoments] = useState<MomentMap | undefined>(outline.moments);
  // Minutos que faltan por escribir, por línea. null es que la línea se queda sin minuto
  const stamps = useRef(new Map<string, LessonMoment | null>());
  // Las líneas que ya se vieron escritas en el esquema. Una que se borra y regresa al deshacer no se acaba de escribir
  const seen = useRef(new Set<string>());
  // Lo que se sabe del apunte guardado. Con él se nota si cambió por otro lado
  const known = useRef(knownNotes(outline));
  const [merged, setMerged] = useState(false);

  const showMoments = (next: MomentMap | undefined) => {
    latest.current = { ...latest.current, moments: next };
    setMoments(next);
  };

  /** Escribe los minutos de las líneas que ya quedaron guardadas */
  const writeStamps = async () => {
    for (const [nodeId, at] of [...stamps.current]) {
      const lineId = known.current.renamed.get(nodeId) ?? nodeId;
      if (findLine(known.current.nodes, lineId) === null) {
        // Espera al guardado que traiga su línea. Si la línea ya se quitó, no hay a quién ponérselo
        if (findLine(latest.current.nodes, nodeId) === null) stamps.current.delete(nodeId);
        continue;
      }
      const before = await repos.outlines.get(outline.id);
      await setMoment(api, { id: userId }, outline.id, lineId, at);
      // El minuto cambia la fecha del apunte. Solo se da por conocida si nadie más lo había cambiado
      if (before && before.updatedAt === known.current.updatedAt) {
        known.current.updatedAt = (await repos.outlines.get(outline.id))?.updatedAt;
      }
      if (stamps.current.get(nodeId) === at) stamps.current.delete(nodeId);
    }
  };

  const { status, schedule, flush, flushThen } = useOutlineAutosave(async (payload) => {
    const saved = await saveLessonNotes(
      api,
      { id: userId },
      outline.id,
      known.current,
      payload.nodes,
    );
    await writeStamps();
    if (saved && known.current.behind) {
      showMoments({ ...saved.moments, ...latest.current.moments });
      setMerged(true);
    }
  });

  // Las órdenes son estables, así el editor y la lista no se vuelven a pintar por ellas
  const writeRef = useRef(writeStamps);
  useEffect(() => {
    writeRef.current = writeStamps;
  });

  const read = useCallback((): NotesAt => latest.current, []);

  /** Pone a la vista por minuto al día con lo que se escribió en el esquema */
  const refresh = useCallback(() => {
    setNodes(latest.current.nodes);
  }, []);

  const stamp = useCallback((nodeId: string, at: LessonMoment) => {
    stamps.current.set(nodeId, at);
    const next = withMoment(latest.current.moments, nodeId, at);
    latest.current = { ...latest.current, moments: next };
    setMoments(next);
  }, []);

  /**
   * Lo que cambió en el editor del esquema. Una línea que se empieza a escribir se queda con el minuto de ahora, y una que
   * regresa al deshacer, con el que tenía. Si no tenía, regresa sin minuto
   */
  const change = useCallback(
    (next: readonly OutlineNode[], now: LessonMoment | null) => {
      const before = latest.current.nodes;
      for (const id of writtenLineIds(before)) seen.current.add(id);
      // Borrarla le quitó el minuto a lo guardado, aunque aquí se siga sabiendo. Por eso se vuelve a escribir
      for (const id of arrivedLineIds(before, next)) {
        const at = latest.current.moments?.[id];
        if (at) stamps.current.set(id, at);
      }
      const fresh = now ? newlyWrittenLine(before, next) : null;
      latest.current = { ...latest.current, nodes: next };
      if (now && fresh && !seen.current.has(fresh) && !latest.current.moments?.[fresh]) {
        stamp(fresh, now);
      }
      schedule({ nodes: [...next], title: outline.title });
    },
    [schedule, stamp, outline.title],
  );

  /** Lo que cambió por minuto, con los minutos como quedan */
  const commit = useCallback(
    (next: NotesAt) => {
      for (const [nodeId, at] of momentChanges(latest.current.moments, next.moments)) {
        stamps.current.set(nodeId, at);
      }
      latest.current = next;
      setNodes(next.nodes);
      setMoments(next.moments);
      schedule({ nodes: [...next.nodes], title: outline.title });
      void flush();
    },
    [schedule, flush, outline.title],
  );

  /** Le pone el minuto a una línea ya escrita y espera a que quede guardado. Falla si no se pudo */
  const stampLine = useCallback(
    async (nodeId: string, at: LessonMoment) => {
      stamp(nodeId, at);
      await flushThen(async (flushed) => {
        if (!flushed.saved) throw new Error('No se guardó el apunte');
        await writeRef.current();
      });
    },
    [stamp, flushThen],
  );

  return {
    nodes,
    moments,
    status,
    /** Lo guardado trae líneas de otro lado que aquí no se ven */
    merged,
    read,
    refresh,
    change,
    commit,
    stampLine,
    flush,
    flushThen,
  };
}
