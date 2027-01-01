// El principio de una nota en texto plano, para nombrar sus botones y decir dentro de cuál se guarda otra. Sin las marcas
// ni las etiquetas, y a una de hueco no le descubre su respuesta
import { maskCloze } from '@/engines/cloze';
import { parseLine } from '@/engines/outline';

const MAX = 48;

export function notePreview(text: string): string {
  const line = parseLine(text);
  const { mark } = line;
  const plain =
    mark.type === 'cloze'
      ? maskCloze(mark.text)
      : mark.type === 'multiline'
        ? mark.front
        : mark.type === 'backward'
          ? mark.right
          : mark.type === 'none'
            ? line.plain
            : mark.left;
  const shown = plain === '' ? text.trim() : plain;
  return shown.length > MAX ? `${shown.slice(0, MAX - 1).trimEnd()}…` : shown;
}
