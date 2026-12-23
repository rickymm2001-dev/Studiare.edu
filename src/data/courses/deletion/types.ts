// Contrato de eliminar un curso. Eliminar es un retiro que el administrador puede deshacer
/**
 * denied es sin permiso o desde otro dispositivo, y unavailable que el servidor todavía no tiene estas funciones o que
 * esta copia no tiene nube. Con unavailable las pantallas no pintan nada
 */
export type DeletionFailure =
  'denied' | 'not_found' | 'no_session' | 'network' | 'invalid' | 'unavailable' | 'unknown';

export type DeletionResult<T> =
  { ok: true; value: T } | { ok: false; reason: DeletionFailure; hint?: string };

export interface DeletionCounts {
  /** Personas con acceso vigente al curso, a una de sus unidades o a una de sus clases */
  activeStudents: number;
  /** Personas que lo ven porque tienen acceso a todos los cursos. No repite a las de arriba */
  allCoursesStudents: number;
  purchases: number;
  /** Compras en espera de pago. Lo que ya se abrió en la pasarela todavía se puede pagar */
  openOrders: number;
}

export interface DeletionImpact extends DeletionCounts {
  removed: boolean;
  hasRequest: boolean;
}

export type SubjectStatus = 'draft' | 'pending' | 'published' | 'hidden';

export interface DeletionRequest extends DeletionCounts {
  id: string;
  subjectId: string;
  title: string;
  /** El alias de quien lo pide. null si su cuenta ya no existe */
  requestedBy: string | null;
  reason: string;
  createdAt: string;
}

export interface RemovedCourse {
  subjectId: string;
  title: string;
  instructor: string | null;
  reason: string;
  removedBy: string | null;
  removedAt: string;
  statusBefore: SubjectStatus;
  requested: boolean;
}

export interface AdminDeletions {
  pending: DeletionRequest[];
  removed: RemovedCourse[];
}

export type NoticeOutcome = 'approved' | 'rejected' | 'removed' | 'restored';

export interface DeletionNotice {
  id: number;
  outcome: NoticeOutcome;
  subjectId: string;
  title: string;
  note: string | null;
  createdAt: string;
}

export interface MyDeletions {
  pending: { id: string; subjectId: string; reason: string; createdAt: string }[];
  removed: { subjectId: string; removedAt: string }[];
  notices: DeletionNotice[];
}

export interface CourseDeletionApi {
  // Del administrador
  impact(subjectId: string): Promise<DeletionResult<DeletionImpact>>;
  list(): Promise<DeletionResult<AdminDeletions>>;
  /** stale es que quien la envió ya no da el curso. No se elimina, y la solicitud queda cerrada */
  approve(requestId: string, note: string): Promise<DeletionResult<'approved' | 'stale'>>;
  reject(requestId: string, note: string): Promise<DeletionResult<true>>;
  remove(subjectId: string, reason: string): Promise<DeletionResult<true>>;
  restore(subjectId: string): Promise<DeletionResult<true>>;
  // Del instructor, solo de sus cursos
  mine(): Promise<DeletionResult<MyDeletions>>;
  request(subjectId: string, reason: string): Promise<DeletionResult<string>>;
  cancel(requestId: string): Promise<DeletionResult<true>>;
  dismissNotice(noticeId: number): Promise<DeletionResult<true>>;
}

export const REASON_MIN = 3;
export const REASON_MAX = 500;
