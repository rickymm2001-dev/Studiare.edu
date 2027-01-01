// Las reseñas de exalumnos en la ficha de un curso. Son las que el admin ya publicó y cuya persona marcó esta materia. Las
// estrellas califican a Studiare (/resena) o las clases de Noé (/resena/noe), nunca la materia, así que se dice y no se
// mezclan con el promedio de las reseñas de quien tiene acceso al curso (SubjectReviews). Cada una dice con quién tomó
// clase. Un fallo de lectura no rompe la ficha
import { useCallback, useId } from 'react';
import { alumniReviewsApi } from '@/data/alumniReviews/api';
import type { AlumniReviewsApi } from '@/data/alumniReviews/alumniReviews';
import { useLoaded } from '@/features/store/useLoaded';
import { alumniLaneText } from '@/i18n/lanes/alumniReviews';
import { Stars } from './Stars';
import { teacherNames } from './teacherNames';

const text = alumniLaneText.course;

export function AlumniReviews({
  subjectId,
  load = alumniReviewsApi.forSubject,
  showEmpty = false,
}: {
  subjectId: string;
  load?: AlumniReviewsApi['forSubject'];
  /** Cuando es lo único de la pestaña, sin reseñas lo dice en vez de dejarla en blanco */
  showEmpty?: boolean;
}) {
  const headingId = useId();
  const read = useCallback(() => load(subjectId), [load, subjectId]);
  const { state } = useLoaded(read);
  const reviews = state.status === 'ready' ? (state.value ?? []) : [];
  if (reviews.length === 0) {
    if (!showEmpty) return null;
    return (
      <p role="status" className="m-0 text-sm text-fg-muted">
        {state.status === 'loading' ? text.loading : text.empty}
      </p>
    );
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div>
        <h2 id={headingId} className="m-0 text-lg font-bold text-fg">
          {text.title}
        </h2>
        <p className="m-0 text-sm text-fg-muted">{text.note}</p>
      </div>
      <ul
        aria-label={text.listLabel}
        className="m-0 flex list-none flex-col divide-y divide-line p-0"
      >
        {reviews.map((review, index) => (
          <li
            key={`${review.createdAt}-${String(index)}`}
            className="flex flex-col gap-1.5 py-4 first:pt-0 last:pb-0"
          >
            <Stars rating={review.rating} />
            <p className="m-0 whitespace-pre-line break-words text-fg">{review.body}</p>
            <p className="m-0 text-sm text-fg-muted">
              <span className="block font-semibold text-fg">{review.name}</span>
              {text.withTeachers(teacherNames(review.teachers))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
