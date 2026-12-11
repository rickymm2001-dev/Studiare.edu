// Los contratos de la transcripción (docs/CLASE_COMO_CENTRO.md, «Hueco para la transcripción», y docs/TRANSCRIPCION.md).
// La cuarta pestaña del panel vive tras la bandera lessonTranscript. La sirve la función del servidor lesson_transcript,
// que revisa has_access, así que el navegador nunca recibe texto de una clase sin acceso vigente. Seleccionar texto, o
// el botón de un segmento, emite onExtract, que llama a las acciones de lessonStudyActions.ts
import {
  loadLessonTranscript,
  type LessonTranscriptResult,
  type LessonTranscriptSegment,
} from '@/data/catalog/lessonTranscript';
import { cloudOrLoad } from '@/features/store/loaders';

export type TranscriptSegment = LessonTranscriptSegment;

/** device se suma al contrato original para decir que la cuenta está abierta en otro dispositivo */
export type LoadTranscript = (lessonId: string, part: number) => Promise<LessonTranscriptResult>;

export interface TranscriptExtract {
  lessonId: string;
  part: number;
  start: number;
  end: number;
  text: string;
  /** A dónde va el texto seleccionado, a una tarjeta o a una línea de apuntes */
  target: 'card' | 'notes';
}

export type OnExtract = (extract: TranscriptExtract) => void;

/** El cargador de siempre. Sin servidor configurado es un fallo con reintento */
export const defaultLoadTranscript: LoadTranscript = async (lessonId, part) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadLessonTranscript(cloud, lessonId, part) : { ok: false, reason: 'failed' };
};
