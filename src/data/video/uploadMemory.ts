// Lo que este navegador recuerda de una subida de video que no ha terminado, para seguirla después de recargar o de
// quedarse sin internet (docs/VIDEO.md). Nunca guarda la firma ni el id del video. La firma se le pide otra vez al servidor,
// que revisa la sesión y el permiso. La dirección de la subida no sirve sin ella. Sin almacenamiento disponible todo
// funciona, solo que una subida cortada empieza desde cero
import { z } from 'zod';

export const UPLOAD_KEY_PREFIX = 'studiare.videoUpload.v1.';

/** La razón con la que se corta una subida que se quiere poder seguir, por ejemplo al salir de la pantalla */
export const KEEP_UPLOAD = 'keep-upload';

const KeptSchema = z.object({
  /** De cuál subida se habla. No es el id del video */
  job: z.string().min(1).max(64),
  uploadUrl: z.url().max(2000),
  name: z.string().max(500),
  size: z.number().int().positive(),
  lastModified: z.number(),
  /** Lo último que se supo que llegó. Al seguirla se le pregunta a Bunny */
  sent: z.number().int().min(0),
  /** Hasta cuándo se puede seguir. ISO 8601 */
  expiresAt: z.iso.datetime({ offset: true }),
});
export type KeptUpload = z.infer<typeof KeptSchema>;

const keyOf = (lessonId: string, part: number): string =>
  `${UPLOAD_KEY_PREFIX}${lessonId}.${String(part)}`;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** La subida que se puede seguir en esa parte, o null si no hay, ya venció o está rota */
export function readKeptUpload(
  lessonId: string,
  part: number,
  now: number = Date.now(),
): KeptUpload | null {
  try {
    const raw = storage()?.getItem(keyOf(lessonId, part));
    if (raw === null || raw === undefined) return null;
    const parsed = KeptSchema.safeParse(JSON.parse(raw));
    if (parsed.success && Date.parse(parsed.data.expiresAt) > now) return parsed.data;
  } catch {
    // Un dato roto vale como si no hubiera
  }
  forgetUpload(lessonId, part);
  return null;
}

export function keepUpload(lessonId: string, part: number, value: KeptUpload): void {
  try {
    storage()?.setItem(keyOf(lessonId, part), JSON.stringify(value));
  } catch {
    // Almacenamiento lleno o bloqueado. La subida sigue, solo que no se podrá retomar
  }
}

export function forgetUpload(lessonId: string, part: number): void {
  try {
    storage()?.removeItem(keyOf(lessonId, part));
  } catch {
    // Nada que hacer
  }
}

/** Si ese archivo es el de la subida guardada. Con otro, seguirla mezclaría dos videos */
export const isSameFile = (
  kept: KeptUpload,
  file: { name: string; size: number; lastModified: number },
): boolean =>
  kept.name === file.name && kept.size === file.size && kept.lastModified === file.lastModified;
