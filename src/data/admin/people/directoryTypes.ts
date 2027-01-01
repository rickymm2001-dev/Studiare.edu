// Contrato de la tabla de personas del admin, con su universidad, su comisión y sus cursos, y de sus dispositivos
import type { PeopleResult } from './peopleApi';

/** suspended son las cuentas con una suspensión vigente. La base lo entiende desde 20270209000003_admin_closing.sql */
export type DirectoryFilter = 'all' | 'student' | 'instructor' | 'admin' | 'promoter' | 'suspended';

/**
 * suspended gana sobre no_password, que es una cuenta pasada del sitio anterior que todavía no crea su contraseña. active
 * es todo lo demás, y no dice que tenga cursos ni que haya entrado hace poco
 */
export type PersonState = 'active' | 'no_password' | 'suspended';

export interface PersonCourse {
  id: string;
  slug: string;
  title: string;
}

/** Lo que agrega admin_list_people_state (20270215000005_people_directory_state.sql) */
export interface PersonDetail {
  state: PersonState;
  /** Tiene un acceso vigente a todos los cursos */
  allCourses: boolean;
  /** Los primeros 12 que puede ver hoy. Cuántos son en total lo dice courses */
  sees: readonly PersonCourse[];
  /** Los primeros 12 que imparte, y cuántos son en total */
  teaches: readonly PersonCourse[];
  teachesTotal: number;
}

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
  /** Falta si la base todavía no tiene admin_list_people_state. Entonces la tabla solo dice cuántos cursos son */
  detail?: PersonDetail;
}

export interface DirectoryPage {
  rows: DirectoryRow[];
  total: number;
  /** La base tiene admin_list_people_state, así que también sabe filtrar por estado y por materia. Falta si no la tiene */
  detailed?: true;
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
    /** Solo las cuentas en ese estado. Con suspended en filter no hace falta */
    state?: PersonState;
    /** Solo quien puede ver o imparte ese curso. El admin y el dueño salen siempre, porque ven todos */
    subjectId?: string;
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
