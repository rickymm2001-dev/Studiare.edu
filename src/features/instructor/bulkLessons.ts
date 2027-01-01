// Subir varias clases de una vez en una unidad, por ejemplo un curso completo grabado en Teams. Lo que no necesita React
// ni la nube. El nombre de clase que se propone a partir del nombre del archivo, el orden natural de los archivos,
// cuáles no se pueden subir por su tamaño o su tipo y las señales de que un archivo no va (una copia, o dos que empiezan
// con el mismo número). El instructor revisa y corrige cada nombre antes de empezar
import { videoFileProblem, type VideoLimits } from '@/data/video/videoLimits';
import { LESSON_TITLE_MAX } from './lessonLimits';

/** La extensión del archivo, igual que la lee videoFileProblem */
const EXTENSION = /\.[A-Za-z0-9]{1,8}$/;
/**
 * Una extensión de video que quedó repetida, como en «clase 16.mp4.mp4», que pasa en Windows con las extensiones ocultas
 */
const VIDEO_EXTENSION = /\.(?:mp4|m4v|mov|mkv|webm|avi|wmv|mpe?g)$/i;

/**
 * La numeración del principio, como «12. », «12 - », «12_», «12) » o «12.- ». Solo con su separador, para no comerse un
 * número que es parte del nombre, y nunca pegada a otro dígito, para no partir algo como «1.5». Un número que empieza con
 * cero, como «01 », solo sirve para ordenar archivos, así que con un espacio basta
 */
const NUMBERING = /^\s*(?:\d{1,4}\s*(?:\.-|[.)_:–—-])|0\d{1,3}\s)\s*(?!\d)/;

const LEADING_NUMBER = /^\s*(\d+)/;

/**
 * Lo que Teams le pone al final a una grabación, en español o en inglés, con la marca de copia que Windows le agrega a un
 * archivo repetido, como «(1)» o «- copia»
 */
const TEAMS_SUFFIX =
  /[\s_-]+(?:grabaci[oó]n de (?:la )?reuni[oó]n|meeting recording)(?:\s*\(\d+\)|[\s_-]+(?:copia|copy)(?:\s*\(?\d+\)?)?)?\s*$/iu;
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

/** Lo que ya cierra una parte del nombre, así que antes de la siguiente no hace falta otro punto */
const CLOSES = /[.,;:!?]/u;

/**
 * La letra que empieza una parte nueva, en mayúscula. Una palabra que ya trae mayúsculas por dentro, como pH o mRNA, se
 * queda como venía
 */
const capital = (letter: string, next: string): string =>
  /\p{Lu}/u.test(next) ? letter : letter.toLocaleUpperCase('es-MX');

/**
 * Los espacios seguidos como uno solo, y el guion bajo según lo que hace en el nombre. spaced dice si el nombre del
 * archivo trae espacios, y se decide con el nombre completo para que los de un mismo patrón queden iguales. En un nombre
 * sin espacios el guion bajo separa palabras y vale un espacio. En uno con espacios separa partes, como el tema y la
 * clase en «F. Celular_Distribución del agua» o «Clase 1_clasificación», y vale un punto con la parte que sigue en
 * mayúscula. Así queda «F. Celular. Distribución del agua» y «Clase 1. Clasificación», y no se pierde dónde empezaba la
 * clase. Un guion bajo pegado al principio de una palabra, como en «Reunión en _General_», no separa nada y se quita
 */
function tidy(raw: string, spaced: boolean): string {
  const parted = spaced
    ? raw
        .replace(/(^|\s)_+(?=[^\s_])/gu, '$1')
        .replace(
          /(?<=(\S))\s*_+\s*(\S)(?=(\S?))/gu,
          (_whole, before: string, letter: string, next: string) =>
            `${CLOSES.test(before) ? ' ' : '. '}${capital(letter, next)}`,
        )
    : raw;
  return parted.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Los guiones bajos seguidos que separan algo en el nombre. No cuenta el de adentro de la fecha de Teams (20260112_101503),
 * que es parte de la fecha
 */
const UNDERSCORES = /(?<!\d{8})_+|_+(?!\d{6}(?:$|[\s_-]))/gu;

/**
 * Un tramo sin espacios con dos o más guiones bajos, como «Introduccion_a_la_fisiologia», los usa para separar palabras, y
 * cada uno vale un espacio. Así no se parte en «Introduccion. A. La. Fisiologia» aunque el resto del nombre traiga
 * espacios. Con uno solo, como «F.Celular_Neurotransmisores» o «1_clasificación», lo decide tidy
 */
function wordRuns(value: string): string {
  return value.replace(/\S+/gu, (run) =>
    (run.match(UNDERSCORES)?.length ?? 0) >= 2 ? run.replace(UNDERSCORES, ' ') : run,
  );
}

/**
 * Corta a max caracteres como los cuenta la base (char_length), no en unidades de UTF-16. Si el corte cae a media palabra
 * y hay un espacio no muy atrás, corta ahí, para no dejar una palabra partida
 */
function clip(value: string, max: number): string {
  const chars = Array.from(value);
  if (chars.length <= max) return value;
  const cut = chars.slice(0, max);
  if (/\s/u.test(chars[max] ?? ' ')) return cut.join('').trimEnd();
  const space = cut.findLastIndex((char) => /\s/u.test(char));
  return (space >= max * 0.6 ? cut.slice(0, space) : cut).join('').trimEnd();
}

/**
 * El nombre de clase que se propone para un archivo. Sin la extensión, sin la numeración del principio, con los guiones
 * bajos como dicen wordRuns y tidy, y con lo que Teams agrega a una grabación en palabras (fromTeams). Lo demás se queda
 * como venía, también «Clase 1» o un prefijo como «F. Celular», porque el instructor lo edita antes de empezar. Si quitar
 * la numeración lo deja vacío, se queda con ella. Vacío solo si el nombre no trae nada que sirva
 */
export function lessonTitleOf(fileName: string): string {
  // Un nombre que viene de una Mac puede traer los acentos partidos en dos caracteres
  const named = fileName.normalize('NFC').trim();
  const bare = named.replace(EXTENSION, '');
  const raw = bare === named ? bare : bare.replace(VIDEO_EXTENSION, '');
  // Con su numeración, para que «7. F.Celular_Neurotransmisores» cuente igual que «3. F.Celular_Homeostasis y
  // transporte», y sin lo que agrega Teams, que trae sus propios espacios
  const spaced = /\s/u.test(raw.replace(TEAMS_SUFFIX, '').replace(TEAMS_STAMP, ''));
  // La numeración no cuenta en el tramo, para que «12_Renal_Nefrona y asa» quede igual que «12. Renal_Nefrona y asa»
  const numbering = NUMBERING.exec(raw)?.[0] ?? '';
  const base = fromTeams(numbering + wordRuns(raw.slice(numbering.length)));
  const title = tidy(base.replace(NUMBERING, ''), spaced) || tidy(base, spaced);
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

/** empty es un archivo de 0 bytes, como una descarga o una exportación que falló */
export type FileProblem = 'type' | 'too_large' | 'empty';

/**
 * Qué tiene de malo un archivo según el tope y los tipos de video. null si se puede subir, o si los límites no se
 * pudieron leer y entonces decide el servidor. Uno vacío nunca se puede subir, haya límites o no
 */
export const fileProblemOf = (
  file: { name: string; size: number },
  limits: VideoLimits | null,
): FileProblem | null => {
  if (file.size <= 0) return 'empty';
  return limits === null ? null : videoFileProblem(file, limits);
};
