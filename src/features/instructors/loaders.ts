// Cargadores por omisión del perfil público del instructor. Cada pantalla los recibe por props para probarse sin red.
// Arman también la dirección pública de la foto, que solo sale de una ruta con la forma que da la base. Un fallo es
// failed y nunca lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  instructorPhotoUrl,
  loadMyInstructorProfile,
  loadPublicInstructor,
  loadPublicInstructors,
  loadSubjectInstructor,
  saveMyInstructorProfile,
  uploadMyInstructorPhoto,
  removeMyInstructorPhoto,
  loadAdminInstructorProfiles,
  publishInstructorProfile,
  type AdminProfilesResult,
  type InstructorCard,
  type MyProfileResult,
  type ProfileRequests,
  type ProfileInput,
  type PublicInstructor,
  type PublishProfileResult,
  type SaveProfileResult,
} from '@/data/instructor/profiles';
import {
  cloudOrLoad,
  defaultLoadCatalog,
  defaultLoadPublicReviews,
} from '@/features/store/loaders';

export interface InstructorCardView extends InstructorCard {
  photoUrl: string | null;
}
export interface InstructorProfileView extends PublicInstructor {
  photoUrl: string | null;
}

export type CardsResult =
  { ok: true; instructors: InstructorCardView[] } | { ok: false; reason: 'failed' };
export type ProfileResult =
  { ok: true; instructor: InstructorProfileView | null } | { ok: false; reason: 'failed' };
export type SubjectCardResult =
  { ok: true; instructor: InstructorCardView | null } | { ok: false; reason: 'failed' };

export type LoadInstructors = () => Promise<CardsResult>;
export type LoadInstructor = (slug: string) => Promise<ProfileResult>;
export type LoadSubjectInstructorView = (subjectId: string) => Promise<SubjectCardResult>;

const failed = { ok: false, reason: 'failed' } as const;

const withPhoto = <T extends InstructorCard>(cloud: SupabaseClient, card: T) => ({
  ...card,
  photoUrl: instructorPhotoUrl(cloud, card.photoPath),
});

export const defaultLoadInstructors: LoadInstructors = async () => {
  const cloud = await cloudOrLoad();
  if (!cloud) return failed;
  const result = await loadPublicInstructors(cloud);
  if (!result.ok) return failed;
  return { ok: true, instructors: result.instructors.map((card) => withPhoto(cloud, card)) };
};

export const defaultLoadInstructor: LoadInstructor = async (slug) => {
  const cloud = await cloudOrLoad();
  if (!cloud) return failed;
  const result = await loadPublicInstructor(cloud, slug);
  if (!result.ok) return failed;
  return {
    ok: true,
    instructor: result.instructor ? withPhoto(cloud, result.instructor) : null,
  };
};

export const defaultLoadSubjectInstructor: LoadSubjectInstructorView = async (subjectId) => {
  const cloud = await cloudOrLoad();
  if (!cloud) return failed;
  const result = await loadSubjectInstructor(cloud, subjectId);
  if (!result.ok) return failed;
  return {
    ok: true,
    instructor: result.instructor ? withPhoto(cloud, result.instructor) : null,
  };
};

// Lo del instructor y lo del admin. Solo se usan desde sus paneles
export interface MyProfileView {
  profile: NonNullable<Extract<MyProfileResult, { ok: true }>['profile']> & {
    photoUrl: string | null;
  };
}
export type MyProfileLoaded =
  | { ok: true; profile: MyProfileView['profile'] | null; requests: ProfileRequests }
  | Extract<MyProfileResult, { ok: false }>;

export interface ProfilePanelApi {
  load: () => Promise<MyProfileLoaded>;
  save: (input: ProfileInput) => Promise<SaveProfileResult>;
  uploadPhoto: (dataUrl: string) => Promise<SaveProfileResult>;
  removePhoto: () => Promise<SaveProfileResult>;
}

const noCloudSession = { ok: false, reason: 'unauthorized' } as const;

export const defaultProfilePanelApi: ProfilePanelApi = {
  load: async () => {
    const cloud = await cloudOrLoad();
    if (!cloud) return noCloudSession;
    const result = await loadMyInstructorProfile(cloud);
    if (!result.ok) return result;
    return {
      ok: true,
      requests: result.requests,
      profile: result.profile
        ? { ...result.profile, photoUrl: instructorPhotoUrl(cloud, result.profile.photoPath) }
        : null,
    };
  },
  save: async (input) => {
    const cloud = await cloudOrLoad();
    return cloud ? saveMyInstructorProfile(cloud, input) : noCloudSession;
  },
  uploadPhoto: async (dataUrl) => {
    const cloud = await cloudOrLoad();
    return cloud ? uploadMyInstructorPhoto(cloud, dataUrl) : noCloudSession;
  },
  removePhoto: async () => {
    const cloud = await cloudOrLoad();
    return cloud ? removeMyInstructorPhoto(cloud) : noCloudSession;
  },
};

export interface AdminProfileView {
  userId: string;
  slug: string;
  displayName: string;
  tagline: string;
  bio: string;
  photoUrl: string | null;
  published: boolean;
  updatedAt: string;
}
export type AdminProfilesLoaded =
  { ok: true; profiles: AdminProfileView[] } | Extract<AdminProfilesResult, { ok: false }>;

export interface ProfileAdminApi {
  list: () => Promise<AdminProfilesLoaded>;
  publish: (userId: string, publish: boolean) => Promise<PublishProfileResult>;
}

export const defaultProfileAdminApi: ProfileAdminApi = {
  list: async () => {
    const cloud = await cloudOrLoad();
    if (!cloud) return noCloudSession;
    const result = await loadAdminInstructorProfiles(cloud);
    if (!result.ok) return result;
    return {
      ok: true,
      profiles: result.profiles.map((profile) => ({
        userId: profile.userId,
        slug: profile.slug,
        displayName: profile.displayName,
        tagline: profile.tagline,
        bio: profile.bio,
        photoUrl: instructorPhotoUrl(cloud, profile.photoPath),
        published: profile.published,
        updatedAt: profile.updatedAt,
      })),
    };
  },
  publish: async (userId, publish) => {
    const cloud = await cloudOrLoad();
    return cloud ? publishInstructorProfile(cloud, userId, publish) : noCloudSession;
  },
};

// Las reseñas de los cursos de un instructor, para su perfil público (lámina 7 del 16 de diciembre de 2026). Salen de
// las reseñas visibles de cada materia que da, con la misma función pública de la ficha. El promedio se pondera por
// el número de reseñas de cada materia. Un fallo en una materia la deja fuera, y si fallan todas es failed
export interface InstructorReviewView {
  rating: number;
  body: string;
  updatedAt: string;
  displayName: string;
  courseTitle: string;
}
export type InstructorReviewsResult =
  | { ok: true; average: number; count: number; reviews: InstructorReviewView[] }
  | { ok: false; reason: 'failed' };
export type LoadInstructorReviews = (
  subjectSlugs: readonly string[],
) => Promise<InstructorReviewsResult>;

export const defaultLoadInstructorReviews: LoadInstructorReviews = async (subjectSlugs) => {
  if (subjectSlugs.length === 0) return { ok: true, average: 0, count: 0, reviews: [] };
  const catalog = await defaultLoadCatalog();
  if (!catalog.ok) return failed;
  const subjects = catalog.catalog.subjects.filter((subject) =>
    subjectSlugs.includes(subject.slug),
  );
  const results = await Promise.all(
    subjects.map(async (subject) => ({
      subject,
      result: await defaultLoadPublicReviews(subject.id),
    })),
  );
  if (subjects.length > 0 && results.every(({ result }) => !result.ok)) return failed;
  let count = 0;
  let weighted = 0;
  const reviews: InstructorReviewView[] = [];
  for (const { subject, result } of results) {
    if (!result.ok || !result.reviews) continue;
    count += result.reviews.count;
    weighted += result.reviews.average * result.reviews.count;
    for (const review of result.reviews.reviews)
      reviews.push({ ...review, courseTitle: subject.title });
  }
  reviews.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { ok: true, average: count > 0 ? weighted / count : 0, count, reviews };
};
