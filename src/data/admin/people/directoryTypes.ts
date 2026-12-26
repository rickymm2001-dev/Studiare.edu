// Contrato de la tabla de personas del admin, con su universidad, su comisión y sus cursos, y de sus dispositivos
import type { PeopleResult } from './peopleApi';

/** suspended son las cuentas con una suspensión vigente. La base lo entiende desde 20270209000003_admin_closing.sql */
export type DirectoryFilter = 'all' | 'student' | 'instructor' | 'admin' | 'promoter' | 'suspended';

export interface DirectoryRow {
  userId: string;
  alias: string | null;
  /** Nombre completo que la persona dio al registrarse o en su Perfil. Solo lo ve el admin */
  fullName: string | null;
  email: string | null;
  university: string | null;
  role: string;
  promoter: boolean;
  /** Cursos distintos que puede ver hoy */
  courses: number;
  createdAt: string;
}

export interface DirectoryPage {
  rows: DirectoryRow[];
  total: number;
}

export interface DirectoryCounts {
  /** Alumnos con al menos un acceso vigente */
  activeStudents: number;
  /** Instructores con al menos un curso publicado */
  activeInstructors: number;
  /** Instructores con la semblanza o la foto en revisión */
  profilesToReview: number;
}

export interface PersonDevice {
  id: string;
  /** Navegador y sistema, por ejemplo Safari en iOS */
  label: string | null;
  lastSeenAt: string | null;
}

export interface DirectoryApi {
  list(input: {
    /** Se busca en el alias, el nombre completo y el correo, sin acentos ni mayúsculas. Vacío son todas */
    query: string;
    filter: DirectoryFilter;
    /** Desde 0, como en peopleApi.search */
    page: number;
    /** Hasta 100 */
    pageSize: number;
  }): Promise<PeopleResult<DirectoryPage>>;
  counts(): Promise<PeopleResult<DirectoryCounts>>;
  /** Solo los que siguen activos, el más reciente primero */
  devices(userId: string): Promise<PeopleResult<PersonDevice[]>>;
  /** Da de baja un solo dispositivo. Si era el activo, cierra su sesión */
  releaseDevice(userId: string, deviceId: string): Promise<PeopleResult<true>>;
}
