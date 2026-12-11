// El hueco de la transcripción (docs/CLASE_COMO_CENTRO.md, «Hueco para la transcripción»). Solo los tipos. La
// cuarta pestaña del panel vive tras la bandera lessonTranscript, apagada, y todavía no se construye. La servirá una
// función del servidor que revise has_access, así que el navegador nunca recibe texto de una clase sin acceso vigente.
// Seleccionar texto emite onExtract, que llamará a las acciones de lessonStudyActions.ts
export interface TranscriptSegment {
  id: string;
  /** Segundos dentro de la parte */
  start: number;
  end: number;
  text: string;
}

export type LoadTranscript = (
  lessonId: string,
  part: number,
) => Promise<
  | { ok: true; segments: TranscriptSegment[]; corrected: boolean }
  | { ok: false; reason: 'none' | 'no_access' | 'failed' }
>;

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
