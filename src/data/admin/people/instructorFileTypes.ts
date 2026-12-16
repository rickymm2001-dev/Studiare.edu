// Contrato de la ficha del instructor en Personas. El admin la escribe, la revisa por partes y la publica
import type { InstructorExtras } from '@/data/instructor/extras';
import type { PeopleResult } from './peopleApi';

/** En revisión hasta que el admin la autoriza. Oculta no sale en la página aunque el perfil esté publicado */
export type ReviewState = 'review' | 'approved' | 'hidden';
export type ProfilePart = 'bio' | 'photo';

export interface InstructorFile {
  userId: string;
  /** null si todavía no tiene perfil y solo se le pidió una parte. Entonces displayName trae su alias */
  slug: string | null;
  displayName: string;
  tagline: string;
  bio: string;
  photoUrl: string | null;
  discipline: string | null;
  license: string | null;
  university: string | null;
  /** Los seis datos opcionales del perfil. Solo los que tienen texto */
  extras: InstructorExtras;
  /** AAAA-MM-DD. Nunca sale en la página pública */
  birthDate: string | null;
  courses: string[];
  memberSince: string;
  bioState: ReviewState;
  photoState: ReviewState;
  bioRequestedAt: string | null;
  photoRequestedAt: string | null;
  published: boolean;
}

export interface InstructorFileInput {
  displayName: string;
  tagline: string;
  bio: string;
  discipline: string;
  license: string;
  university: string;
  birthDate: string | null;
  /** Si no viene, los seis datos no se tocan */
  extras?: InstructorExtras;
}

export interface InstructorFileApi {
  /** null si todavía no tiene perfil ni nada pedido */
  read(userId: string): Promise<PeopleResult<InstructorFile | null>>;
  /** Crea o cambia el perfil. Lo que escribe el admin queda autorizado */
  save(userId: string, input: InstructorFileInput): Promise<PeopleResult<true>>;
  /** Foto ya recortada en JPEG, como data URL */
  savePhoto(userId: string, dataUrl: string): Promise<PeopleResult<true>>;
  review(
    userId: string,
    part: ProfilePart,
    state: 'approved' | 'hidden',
  ): Promise<PeopleResult<true>>;
  /** Le pide al instructor una semblanza o una foto nueva. Le sale en su panel y por correo si están encendidos */
  request(userId: string, part: ProfilePart): Promise<PeopleResult<true>>;
  /** Publicar muestra solo las partes autorizadas */
  publish(userId: string, published: boolean): Promise<PeopleResult<true>>;
}
