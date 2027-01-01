// Cómo se acomoda lo que se encima en un día de la semana con horas. Lo que empieza casi junto se reparte en carriles. Lo que
// empieza después va encima y un poco a la derecha, como en los calendarios de siempre, porque en una columna angosta los
// carriles dejaban los títulos en letras sueltas. De lo de abajo queda a la vista el principio, que es donde dice qué es
import { laneBlocks, type Lane } from '@/engines/agenda';

export interface Stacked<T> extends Lane<T> {
  /** Cuántas filas quedan debajo, desde 0 */
  depth: number;
  /** Los minutos que se ven antes de que otra la tape */
  seen: number;
}

interface Row<T> {
  start: number;
  depth: number;
  blocks: { item: T; start: number; end: number }[];
}

/** gap son los minutos que necesita un título para leerse. Lo que empieza antes de eso comparte la fila */
export function stackBlocks<T>(
  blocks: readonly { item: T; start: number; end: number }[],
  gap: number,
): Stacked<T>[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  const rows: Row<T>[] = [];
  for (const block of sorted) {
    const under = rows.filter((row) => row.blocks.some(({ end }) => end > block.start));
    const last = under.at(-1);
    if (last && block.start - last.start < gap) last.blocks.push(block);
    else {
      const depth = Math.max(-1, ...under.map((row) => row.depth)) + 1;
      rows.push({ start: block.start, depth, blocks: [block] });
    }
  }
  return rows.flatMap((row, index) => {
    const above = rows.slice(index + 1).filter(({ depth }) => depth > row.depth);
    return laneBlocks(row.blocks).map((block) => {
      const covers = above.filter(({ start }) => start > block.start && start < block.end);
      const until = Math.min(block.end, ...covers.map(({ start }) => start));
      return { ...block, depth: row.depth, seen: until - block.start };
    });
  });
}
