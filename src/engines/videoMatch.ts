// Emparejar los archivos de video originales con las clases del sitio, para la mudanza de YouTube a Bunny. Puro y sin
// adivinar. Un archivo se liga a una clase solo cuando el nombre es el mismo y no hay otra que se llame igual. Todo lo
// dudoso se queda sin ligar para que lo elija una persona

/** Un video de una clase. Una clase puede tener varias partes */
export interface VideoSlot {
  lessonId: string;
  part: number;
  lessonTitle: string;
}

/** Un renglón de la lista que relaciona cada video de YouTube con su clase */
export interface VideoListRow {
  lessonId: string;
  part: number;
  title: string;
  /** El enlace de YouTube. Distingue dos videos que se llaman igual */
  link: string;
}

export const slotKey = (slot: { lessonId: string; part: number }): string =>
  `${slot.lessonId}/${String(slot.part)}`;

/**
 * Un nombre para comparar. Sin extensión, sin acentos, sin signos y sin el (1) que pone el navegador al descargar dos
 * veces. YouTube Studio quita del nombre del archivo los signos que Windows no acepta, y por eso no cuentan
 */
export function comparableName(name: string): string {
  return name
    .replace(/\.(mp4|m4v|mov|mkv|webm|avi|wmv|mpe?g)$/i, '')
    .replace(/\s*\(\d{1,2}\)$/, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Lee un CSV con comas, comillas dobles y saltos dentro de las comillas */
export function parseCsv(source: string): string[][] {
  const text = source.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text.charAt(i + 1) === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      rows.push([...row, cell.replace(/\r$/, '')]);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) rows.push([...row, cell.replace(/\r$/, '')]);
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''));
}

/** La lista VIDEOS-PARA-BUNNY.csv. null si no trae las columnas que hacen falta */
export function parseVideoList(source: string): VideoListRow[] | null {
  const [header, ...rows] = parseCsv(source);
  if (!header) return null;
  const at = (name: string) => header.findIndex((cell) => cell.trim() === name);
  const title = at('Título en YouTube');
  const link = at('Enlace');
  const lesson = at('id_clase');
  const part = at('Parte');
  if ([title, link, lesson, part].includes(-1)) return null;
  return rows.flatMap((cells) => {
    const lessonId = (cells[lesson] ?? '').trim();
    const number = Number((cells[part] ?? '').trim());
    if (lessonId === '' || !Number.isInteger(number) || number < 1) return [];
    return [
      {
        lessonId,
        part: number,
        title: (cells[title] ?? '').trim(),
        link: (cells[link] ?? '').trim(),
      },
    ];
  });
}

/** Los nombres con que se reconoce una parte por el nombre de su clase */
function slotNames(slot: VideoSlot, alone: boolean): string[] {
  const n = String(slot.part);
  const names = [`${slot.lessonTitle} parte ${n}`, `${slot.lessonTitle} video ${n}`];
  return (alone ? [slot.lessonTitle, ...names] : names).map(comparableName);
}

/**
 * Qué archivo le toca a cada video. La llave es slotKey y el valor la posición del archivo. Un mismo archivo puede ir
 * a dos clases cuando la lista dice que las dos usan el mismo video de YouTube, como una clase y su muestra
 */
export function matchVideoFiles(
  fileNames: readonly string[],
  slots: readonly VideoSlot[],
  list: readonly VideoListRow[] = [],
): Map<string, number> {
  // Un nombre repetido entre los archivos no dice cuál es el bueno
  const files = new Map<string, number | null>();
  fileNames.forEach((name, index) => {
    const key = comparableName(name);
    if (key !== '') files.set(key, files.has(key) ? null : index);
  });

  // Un título que en la lista lleva a dos videos distintos tampoco
  const linksOf = new Map<string, Set<string>>();
  for (const row of list) {
    const key = comparableName(row.title);
    linksOf.set(key, (linksOf.get(key) ?? new Set()).add(row.link));
  }
  const listed = new Map(list.map((row) => [slotKey(row), comparableName(row.title)]));

  const partsOf = new Map<string, number>();
  for (const { lessonId } of slots) partsOf.set(lessonId, (partsOf.get(lessonId) ?? 0) + 1);
  const named = slots.map((slot) => ({
    slot,
    names: slotNames(slot, partsOf.get(slot.lessonId) === 1),
  }));
  const owners = new Map<string, number>();
  for (const { names } of named) {
    for (const name of new Set(names)) owners.set(name, (owners.get(name) ?? 0) + 1);
  }

  const out = new Map<string, number>();
  for (const { slot, names } of named) {
    const key = slotKey(slot);
    const title = listed.get(key) ?? '';
    // La lista manda. El nombre de la clase es para los videos que en la lista no tienen título
    const found =
      title !== ''
        ? linksOf.get(title)?.size === 1
          ? files.get(title)
          : undefined
        : names
            .filter((name) => owners.get(name) === 1)
            .map((name) => files.get(name))
            .find((index) => typeof index === 'number');
    if (typeof found === 'number') out.set(key, found);
  }
  return out;
}
