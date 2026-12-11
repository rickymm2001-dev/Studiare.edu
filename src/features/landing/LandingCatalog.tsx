// Catálogo con precios de la portada. Hasta seis tarjetas de curso reales (las del catálogo público, con su precio
// de la base), chips de materia que llevan a /cursos?materia= y el botón para ver todos. Cargando muestra
// esqueletos, sin cursos dice Próximamente y con un fallo explica qué pasó y deja volver a intentar, sin romper la
// página. Conserva [data-catalog-slot] para las pruebas. Ningún precio se escribe aquí
import { ArrowRight, CalendarClock } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { CourseCard, CourseCardSkeleton } from '@/features/catalog/CourseCard';
import { catalogPath, subjectPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { Badge } from '@/ui/components/badge';
import { FEATURED_COURSES, pickFeaturedCourses, type LoadLandingCatalog } from './landingData';

const text = landingLaneText.pregrado;
const copy = text.catalog;

export function LandingCatalog({ load }: { load: LoadLandingCatalog }) {
  const { state, retry } = useLoaded(load);
  const catalog = state.status === 'ready' ? state.value : null;
  const courses = useMemo(() => (catalog ? pickFeaturedCourses(catalog) : []), [catalog]);
  const allLink = (
    <Link to={catalogPath} className="ld-btn ld-btn--navy lm-btn-main">
      {copy.all}
      <ArrowRight aria-hidden className="lm-btn-main__arrow size-5" />
    </Link>
  );

  return (
    <section id="catalogo" aria-labelledby="catalogo-titulo" className="lm-section">
      <div className="ld-container">
        <h2 id="catalogo-titulo" className="lm-title">
          {copy.title}
        </h2>
        <p className="lm-lead">{copy.intro}</p>
        <div data-catalog-slot="" className="lm-catalog">
          {state.status === 'loading' ? (
            <div role="status">
              <span className="sr-only">{copy.loading}</span>
              <ul aria-hidden className="lm-courses">
                {Array.from({ length: FEATURED_COURSES }, (_, n) => (
                  <CourseCardSkeleton key={n} />
                ))}
              </ul>
            </div>
          ) : null}
          {state.status === 'error' ? (
            <div role="alert" className="lm-panel">
              <h3>{copy.errorTitle}</h3>
              <p>{copy.errorBody}</p>
              <div className="lm-panel__actions">
                <button type="button" className="ld-btn ld-btn--outline lm-btn--sm" onClick={retry}>
                  {copy.retry}
                </button>
                <Link to={catalogPath} className="lm-link">
                  {copy.all}
                </Link>
              </div>
            </div>
          ) : null}
          {catalog !== null && courses.length === 0 ? (
            <div role="status" className="lm-panel lm-panel--soft">
              <Badge variant="info" className="self-start">
                <CalendarClock aria-hidden className="size-3.5" />
                {copy.placeholderBadge}
              </Badge>
              <h3>{copy.placeholderTitle}</h3>
              <p>{copy.placeholderText}</p>
              <Link
                to={accessLaneText.paths.signUp}
                className="ld-btn ld-btn--navy lm-btn--sm self-start"
              >
                {text.cta}
              </Link>
            </div>
          ) : null}
          {catalog !== null && courses.length > 0 ? (
            <>
              <ul aria-label={copy.chipsLabel} className="lm-chips">
                {catalog.subjects.map((subject) => (
                  <li key={subject.id}>
                    <Link to={subjectPath(subject.slug)} className="lm-chip">
                      {subject.title}
                    </Link>
                  </li>
                ))}
              </ul>
              <ul aria-label={copy.regionLabel} className="lm-courses">
                {courses.map((course) => (
                  <CourseCard key={course.block.id} course={course} owned={false} />
                ))}
              </ul>
              <p className="lm-catalog__all">{allLink}</p>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
