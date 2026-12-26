// Subir varias clases de una vez en una unidad, por ejemplo un curso completo grabado en Teams. Lo que no necesita React
// ni la nube. El nombre de clase que se propone a partir del nombre del archivo, el orden natural de los archivos,
// cuáles no se pueden subir por su tamaño o su tipo y las señales de que un archivo no va (una copia, o dos que empiezan
// con el mismo número). El instructor revisa y corrige cada nombre antes de empezar
import { videoFileProblem, type VideoLimits } from '@/data/video/videoLimits';
import { LESSON_TITLE_MAX } from './lessonLimits';

/** La extensión del archivo, igual que la lee videoFileProblem */
const EXTENSION = /\.[A-Za-z0-9]{1,8}$/;

/**
 * La numeración del principio, como «12. », «12 - », «12_», «12) » o «12.- ». Solo con su separador, para no comerse un
 * número que es parte del nombre, y nunca pegada a otro dígito, para no partir algo como «1.5»
 */
const NUMBERING = /^\s*\d{1,4}\s*(?:\.-|[.)_:–—-])\s*(?!\d)/;

const LEADING_NUMBER = /^\s*(\d+)/;

/** Lo que Teams le pone al final a una grabación, en español o en inglés */
const TEAMS_SUFFIX = /[\s_-]+(?:grabaci[oó]n de (?:la )?reuni[oó]n|meeting recording)\s*$/iu;
/** La fecha y la hora con que Teams nombra una grabación, como 20260112_101503 */
const TEAMS_STAMP = /[\s_-]*(\d{4})(\d{2})(\d{2})_\d{6}(?=$|[\s_-])/u;
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

/**
 * Un nombre de grabación de Teams como algo que se lee. Sin el «Grabación de la reunión» del final y con la fecha en
 * palabras, como «Fisiología del 12 de enero de 2026». Sin nada antes de la fecha queda «Clase del 12 de enero de 2026».
 * Un nombre que no es de Teams queda igual
 */
function fromTeams(base: string): string {
  const named = base.replace(TEAMS_SUFFIX, '');
  const dated = named.replace(TEAMS_STAMP, (whole, year: string, month: string, day: string) => {
    const name = MONTHS[Number(month) - 1];
    const date = Number(day);
    return name === undefined || date < 1 || date > 31
      ? whole
      : ` del ${String(date)} de ${name} de ${year}`;
  });
  return /^\s*del \d/u.test(dated) ? `Clase${dated}` : dated;
}

/**
 * Los espacios seguidos como uno solo, y el guion bajo según lo que hace en el nombre. En un nombre sin espacios separa
 * palabras y vale un espacio. En uno con espacios, si sigue una mayúscula, separa partes, como el tema y la clase en
 * «F. Celular_Distribución del agua», y vale un punto. Así queda «F. Celular. Distribución del agua» y no se pierde dónde
 * empezaba la clase. Antes de una minúscula, como en «Clase 1_clasificación», sigue valiendo un espacio
 */
function tidy(raw: string): string {
  const spaced = /\s/.test(raw.replace(/_/g, ''));
  const parted = spaced
    ? raw.replace(/(\S?)\s*_+\s*(?=\p{Lu})/gu, (_whole, before: string) =>
        before === '' ? ' ' : `${before}${before === '.' ? ' ' : '. '}`,
      )
    : raw;
  return parted.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Corta a max caracteres como los cuenta la base (char_length), no en unidades de UTF-16 */
function clip(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max ? value : chars.slice(0, max).join('').trimEnd();
}

/**
 * El nombre de clase que se propone para un archivo. Sin la extensión, sin la numeración del principio, con los guiones
 * bajos como dice tidy y con lo que Teams agrega a una grabación en palabras (fromTeams). Lo demás se queda como venía,
 * también «Clase 1» o un prefijo como «F. Celular», porque el instructor lo edita antes de empezar. Si quitar la
 * numeración lo deja vacío, se queda con ella. Vacío solo si el nombre no trae nada que sirva
 */
export function lessonTitleOf(fileName: string): string {
  // Un nombre que viene de una Mac puede traer los acentos partidos en dos caracteres
  const base = fromTeams(fileName.normalize('NFC').trim().replace(EXTENSION, ''));
  const title = tidy(base.replace(NUMBERING, '')) || tidy(base);
  return clip(title, LESSON_TITLE_MAX);
}

/** El número con el que empieza un nombre, o null si no empieza con uno */
export function leadingNumber(name: string): number | null {
  const digits = LEADING_NUMBER.exec(name)?.[1];
  return digits === undefined ? null : Number(digits);
}

const collator = new Intl.Collator('es-MX', { numeric: true, sensitivity: 'base' });

/**
 * El orden natural de dos nombres de archivo. Primero los que empiezan con número, por ese número (el 2 antes del 10).
 * Después los demás, en orden alfabético, donde los números de adentro también cuentan como números
 */
export function compareFileNames(a: string, b: string): number {
  const first = leadingNumber(a);
  const second = leadingNumber(b);
  if (first !== null && second !== null && first !== second) return first - second;
  if (first !== null && second === null) return -1;
  if (first === null && second !== null) return 1;
  return collator.compare(a, b);
}

/** Una copia en orden natural por nombre de archivo. nameOf dice cuál es el nombre de cada uno */
export function sortByFileName<T>(items: readonly T[], nameOf: (item: T) => string): T[] {
  return [...items].sort((a, b) => compareFileNames(nameOf(a), nameOf(b)));
}

/**
 * Un título como para compararlo con otro. Sin acentos partidos, sin espacios de sobra y sin distinguir mayúsculas, para
 * notar que una clase ya existe aunque su nombre se haya escrito un poco distinto
 */
export const titleKey = (title: string): string =>
  title.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('es-MX');

/**
 * Un nombre de archivo que parece la copia de otro, como «Osmolaridad (1).mp4», «Osmolaridad - copia.mp4» o «Copia de
 * Osmolaridad.mp4». Solo es una señal para revisarlo
 */
export function looksLikeCopy(fileName: string): boolean {
  const base = fileName.normalize('NFC').trim().replace(EXTENSION, '');
  return (
    /\(\d+\)\s*$/u.test(base) ||
    /[\s_-](?:copia|copy)(?:\s*\(?\d+\)?)?\s*$/iu.test(base) ||
    /^(?:copia de|copy of)\s/iu.test(base)
  );
}

/** Los números con que empiezan dos o más de los nombres. Señal de que se juntaron archivos de dos materias */
export function repeatedNumbers(names: readonly string[]): ReadonlySet<number> {
  const seen = new Set<number>();
  const repeated = new Set<number>();
  for (const name of names) {
    const number = leadingNumber(name);
    if (number === null) continue;
    if (seen.has(number)) repeated.add(number);
    seen.add(number);
  }
  return repeated;
}

/** Lo que distingue a un archivo elegido, para no ponerlo dos veces si se vuelve a elegir */
export const fileKey = (file: { name: string; size: number; lastModified: number }): string =>
  `${file.name}/${String(file.size)}/${String(file.lastModified)}`;

export type FileProblem = 'type' | 'too_large';

/**
 * Qué tiene de malo un archivo según el tope y los tipos de video. null si se puede subir, o si los límites no se
 * pudieron leer y entonces decide el servidor
 */
export const fileProblemOf = (
  file: { name: string; size: number },
  limits: VideoLimits | null,
): FileProblem | null => (limits === null ? null : videoFileProblem(file, limits));
