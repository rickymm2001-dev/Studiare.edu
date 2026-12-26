// Subir varias clases de una vez en una unidad, por ejemplo un curso completo grabado en Teams. Lo que no necesita React
// ni la nube. El nombre de clase que se propone a partir del nombre del archivo, el orden natural de los archivos y
// cuáles no se pueden subir por su tamaño o su tipo. El instructor revisa y corrige cada nombre antes de empezar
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

/** Guiones bajos como espacios y los espacios seguidos como uno solo */
const tidy = (raw: string): string => raw.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

/** Corta a max caracteres como los cuenta la base (char_length), no en unidades de UTF-16 */
function clip(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max ? value : chars.slice(0, max).join('').trimEnd();
}

/**
 * El nombre de clase que se propone para un archivo. Sin la extensión, sin la numeración del principio y con los guiones
 * bajos como espacios. Lo demás se queda como venía, también «Clase 1» o un prefijo como «F. Celular», porque el
 * instructor lo edita antes de empezar. Si quitar la numeración lo deja vacío, se queda con ella. Vacío solo si el
 * nombre no trae nada que sirva
 */
export function lessonTitleOf(fileName: string): string {
  // Un nombre que viene de una Mac puede traer los acentos partidos en dos caracteres
  const base = fileName.normalize('NFC').trim().replace(EXTENSION, '');
  const title = tidy(base.replace(NUMBERING, '')) || tidy(base);
  return clip(title, LESSON_TITLE_MAX);
}

/** El número con el que empieza un nombre, o null si no empieza con uno */
function leadingNumber(name: string): number | null {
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
