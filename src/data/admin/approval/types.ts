// Contrato de la aprobación de cursos, las clases de muestra y los precios en borrador del admin
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';

export type NodeKind = 'subject' | 'block' | 'lesson';

export interface MissingPrice {
  lessonId: string;
  title: string;
}

export interface ApprovalReply {
  /**
   * Cuántas clases quedaron publicadas con esta aprobación. Cero y sin faltantes es que solo se publicó la unidad o el
   * curso, porque sus clases ya estaban publicadas, o que todo estaba aprobado de antes
   */
  approved: number;
  /** Clases que siguen pendientes porque no tienen precio y no son de muestra */
  missingPrice: MissingPrice[];
}

export interface PendingCount {
  /** Clases que esperan aprobación */
  lessons: number;
  /** Cursos con algo que espera aprobación, sea el curso mismo, una unidad o una clase */
  subjects: number;
}

/** Un renglón del borrador. La llave es kind:targetId, igual que en pricesModel */
export interface DraftRow {
  key: string;
  /** Lo que tecleó el admin, sin signo. null es que no lo tocó */
  amountMxn: number | null;
  months: number | null;
}

export interface PriceDraft {
  rows: DraftRow[];
  savedAt: string;
}

export interface ApprovalApi {
  /** Aprueba una clase, una unidad o el curso con todo lo pendiente que tenga dentro, y publica a sus padres */
  approve(kind: NodeKind, id: string): Promise<CourseAdminResult<ApprovalReply>>;
  pendingCount(): Promise<CourseAdminResult<PendingCount>>;
  /**
   * Pone a la vista u oculta un curso, una unidad o una clase ya aprobados. Lo oculto sale de la tienda y quien ya lo
   * compró lo sigue viendo
   */
  setVisible(kind: NodeKind, id: string, visible: boolean): Promise<CourseAdminResult<true>>;
  /** Marca o desmarca como muestra una clase, o todas las de una unidad o un curso. Devuelve cuántas cambiaron */
  setSample(kind: NodeKind, id: string, on: boolean): Promise<CourseAdminResult<number>>;
  readDraft(subjectId: string): Promise<CourseAdminResult<PriceDraft | null>>;
  saveDraft(subjectId: string, rows: readonly DraftRow[]): Promise<CourseAdminResult<true>>;
  clearDraft(subjectId: string): Promise<CourseAdminResult<true>>;
}
