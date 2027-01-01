// La lista de Por atender, armada con lo que Resumen ya leyó. Primero lo que el instructor puede resolver, con su botón, y
// aparte lo que espera al administrador, que no se cuenta como pendiente suyo. Función pura, sin React
import { sectionPath } from '@/features/shared/panels/panelSections';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { courseIssues, type CourseIssue } from '../courseList';
import type { HomeCourse, HomeCourses, HomeProfile } from './homeData';

const text = panelHomeText.instructor.attend;
const profileText = instructorsLaneText.board;
const profilePath = sectionPath(panelsNav.paths.instructor, panelsNav.instructorPanels.profile);

export interface AttendItem {
  key: string;
  kind: 'material' | 'drafts' | 'profile' | 'waiting' | 'price';
  title: string;
  /** De qué curso o de qué parte es */
  detail: string;
  /** El botón. Solo lo lleva lo que se resuelve aquí */
  action: string | null;
  to: string;
}

export interface ToAttend {
  mine: AttendItem[];
  waiting: AttendItem[];
  /** Los cursos cuyas clases no se pudieron leer, para no decir que todo está en orden */
  unread: string[];
}

const RANK = { profile: 0, material: 1, drafts: 2, waiting: 3, price: 4 } as const;

function ofCourse(course: HomeCourse, issue: CourseIssue): AttendItem | null {
  const item = (
    kind: AttendItem['kind'],
    title: string,
    action: string | null = null,
  ): AttendItem => ({
    key: `${course.id}-${issue.kind}`,
    kind,
    title,
    detail: course.title,
    action,
    to: panelsLaneText.instructor.subjectPath(course.id),
  });
  switch (issue.kind) {
    case 'lessons':
      return item('material', text.noLessons, text.addLessons);
    case 'material':
      return item('material', text.noMaterial(issue.count), text.upload);
    case 'drafts':
      return item('drafts', text.drafts(issue.count), text.review);
    case 'waiting':
      return item('waiting', text.waitingLessons(issue.count));
    case 'price':
      return item('price', text.noPrice);
    case 'unread':
      return null;
  }
}

function ofProfile({ profile, requests }: HomeProfile): AttendItem[] {
  const item = (kind: 'profile' | 'waiting', title: string): AttendItem => ({
    key: `profile-${kind}`,
    kind,
    title,
    detail: text.profile,
    action: kind === 'profile' ? text.goProfile : null,
    to: profilePath,
  });
  const { bio, photo } = requests;
  if (bio || photo) {
    return [
      item(
        'profile',
        bio && photo
          ? profileText.requestedBoth
          : bio
            ? profileText.requestedBio
            : profileText.requestedPhoto,
      ),
    ];
  }
  if (profile === null) return [item('profile', profileText.none)];
  return profile.bioState === 'review' ||
    (profile.photoState === 'review' && profile.photoPath !== null)
    ? [item('waiting', text.profileReview)]
    : [];
}

export function toAttend({ courses }: HomeCourses, profile: HomeProfile | null): ToAttend {
  const fromCourses = courses.flatMap((course) => [
    ...courseIssues(course)
      .map((issue) => ofCourse(course, issue))
      .filter((item) => item !== null),
    // Un curso entero que espera aprobación sin que ninguna de sus clases esté esperando
    ...(course.status === 'pending' && (course.lessons?.waiting ?? 0) === 0
      ? [
          {
            key: `${course.id}-course`,
            kind: 'waiting' as const,
            title: text.waitingCourse,
            detail: course.title,
            action: null,
            to: panelsLaneText.instructor.subjectPath(course.id),
          },
        ]
      : []),
  ]);
  const all = [...(profile ? ofProfile(profile) : []), ...fromCourses].sort(
    (a, b) => RANK[a.kind] - RANK[b.kind],
  );
  return {
    mine: all.filter((item) => item.action !== null),
    waiting: all.filter((item) => item.action === null),
    unread: courses
      .filter((course) => course.status !== 'hidden' && course.lessons === null)
      .map((course) => course.title),
  };
}
