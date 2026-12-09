// Funciones chicas y puras de la tubería de contenido de M1. Sin lectura de archivos
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Título de una sola línea, sin espacios de sobra */
export function cleanTitle(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Texto largo, conserva los saltos de línea. Devuelve nulo si no queda ni una letra ni un número */
export function cleanBody(text: string | undefined): string | null {
  if (text === undefined) return null;
  const cleaned = text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return /[\p{L}\p{N}]/u.test(cleaned) ? cleaned : null;
}

/** "00:45:00" o "0:20:00" a segundos. Nulo si no tiene esa forma */
export function parseDuration(text: string | undefined): number | null {
  if (text === undefined) return null;
  const match = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

export interface YoutubeRef {
  id: string;
  /** La dirección traía notas pegadas o le faltaba el esquema, el id se rescató con una expresión regular */
  repaired: boolean;
  /** La dirección era válida pero no del tipo youtu.be, por ejemplo watch o embed */
  normalized: boolean;
}

const YOUTUBE_ID = /^[\w-]{11}$/;

export function extractYoutubeId(raw: string): YoutubeRef | null {
  const url = raw.trim();
  if (url === '') return null;
  try {
    const parsed = new URL(url);
    if (!/\s/.test(url)) {
      const host = parsed.hostname.replace(/^www\.|^m\./, '');
      let id: string | null = null;
      let canonical = false;
      if (host === 'youtu.be') {
        id = parsed.pathname.slice(1).split('/')[0] ?? null;
        canonical = true;
      } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        id = parsed.searchParams.get('v');
        const path = /^\/(?:embed|shorts|live)\/([\w-]{11})/.exec(parsed.pathname);
        if (!id && path) id = path[1] ?? null;
      }
      if (id && YOUTUBE_ID.test(id)) return { id, repaired: false, normalized: !canonical };
      return null;
    }
  } catch {
    // Sin esquema o con texto pegado, se intenta rescatar el id
  }
  const rescued = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([\w-]{11})(?![\w-])/.exec(url);
  if (rescued?.[1]) return { id: rescued[1], repaired: true, normalized: false };
  return null;
}

// ---------------------------------------------------------------------------------------------------
// Revisión de texto, paso 8 de 8.2
// ---------------------------------------------------------------------------------------------------

export type TextFindingKind = 'instruccion' | 'incompleto';

export interface TextFinding {
  kind: TextFindingKind;
  /** Motivo corto y estable, para contar y para las pruebas */
  reason: string;
}

/** Texto con forma de orden dirigida a una IA o a un sistema. Lo normal en un curso no entra aquí */
const INSTRUCTION_PATTERNS: [string, RegExp][] = [
  [
    'ignora_instrucciones',
    /\b(ignora|ignore|olvida|forget|disregard)\b.{0,40}\b(instrucci|anterior|previous|above)/i,
  ],
  [
    'instrucciones_previas',
    /\b(instrucciones|instructions)\s+(previas|anteriores|previous|above)/i,
  ],
  ['indicador_de_sistema', /(?:^|\n)\s*(system|assistant|sistema|asistente)\s*[:>]/i],
  [
    'rol_de_ia',
    /\b(eres|actúa como|actua como|act as|you are)\s+(un|una|an?)\s+(asistente|ia|ai|modelo|bot|assistant)/i,
  ],
  [
    'menciona_modelo',
    /\b(system prompt|prompt injection|as an ai|language model|modelo de lenguaje)\b/i,
  ],
  [
    'codigo_activo',
    /<\s*(script|iframe|object|embed)\b|javascript\s*:|\bon(error|load|click)\s*=/i,
  ],
  [
    'pide_enviar_datos',
    /\b(env[ií]a|manda|send|post)\b.{0,40}\b(https?:\/\/|correo|email|password|contraseña)/i,
  ],
];

export function scanInstructionShape(text: string): TextFinding[] {
  const findings: TextFinding[] = [];
  for (const [reason, pattern] of INSTRUCTION_PATTERNS) {
    if (pattern.test(text)) findings.push({ kind: 'instruccion', reason });
  }
  return findings;
}

export interface IncompleteScanOptions {
  /** Una pregunta de completar puede traer huecos y terminar en cualquier cosa */
  fillBlank?: boolean;
}

/** Enunciados cortados, con paréntesis abiertos o con marcadores sin llenar */
export function scanIncomplete(text: string, options: IncompleteScanOptions = {}): TextFinding[] {
  const findings: TextFinding[] = [];
  const add = (reason: string): void => {
    findings.push({ kind: 'incompleto', reason });
  };
  const trimmed = text.trim();
  if (trimmed === '') {
    add('vacio');
    return findings;
  }
  if (trimmed.length < 12 && !options.fillBlank) add('muy_corto');
  const count = (char: string): number => trimmed.split(char).length - 1;
  if (count('(') > count(')')) add('parentesis_sin_cerrar');
  if (count('¿') > count('?')) add('interrogacion_sin_cerrar');
  if (count('"') % 2 === 1 || count('“') > count('”')) add('comillas_sin_cerrar');
  if (
    !options.fillBlank &&
    /(?:[,;]|\.\.\.|…|\b(?:y|o|de|del|la|el|que|con|en|por|para))$/i.test(trimmed)
  ) {
    add('termina_abierto');
  }
  if (/\[\s*\.{0,3}\s*\]|\bxxx+\b|\blorem ipsum\b|\bTODO\b|\bpor completar\b/i.test(trimmed)) {
    add('marcador_sin_llenar');
  }
  return findings;
}

/** Quita los dos puntos para los textos que van al informe, que no los lleva en la prosa */
export function noColon(text: string): string {
  return text.replace(/(\S):(?=\S)/g, '$1/').replace(/\s*:\s*/g, ' - ');
}

export function shorten(text: string, max = 80): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}
