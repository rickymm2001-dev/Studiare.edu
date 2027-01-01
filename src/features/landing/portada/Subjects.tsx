// Las materias de la portada. Salen del catálogo que ya se cargó, cada una lleva a su curso en la tienda y cuenta lo que
// trae. Los cursos que el servidor anuncia como próximos van al final, marcados, y llevan a su registro anticipado. Aquí no
// se escribe ninguna materia ni ningún precio
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { catalogPath, coursePath } from '@/features/store/paths';
import type { Loaded } from '@/features/store/useLoaded';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { bandSubjects, type BandSubject } from '../landingData';
import { SectionHead } from './SectionHead';
import { SECTION_IDS } from './sections';

const text = landingLaneText.pregrado;
const copy = text.subjects;

function SubjectLink({ subject }: { subject: BandSubject }) {
  return (
    <Link
      to={subject.soon ? waitlistPath(subject.slug) : coursePath(subject.slug)}
      className="po-subjects__item po-card"
    >
      <span className="po-subjects__name">{subject.title}</span>
      {subject.soon ? <span className="po-tag">{copy.soon}</span> : null}
      <span className="po-subjects__count">
        {subject.soon ? copy.soonHint : copy.count(subject.lessons, subject.units)}
      </span>
      <ArrowRight aria-hidden />
    </Link>
  );
}

export function Subjects({
  catalog,
  upcoming,
  retry,
}: {
  catalog: Loaded<StoreCatalog>;
  upcoming: readonly UpcomingCourse[];
  retry: () => void;
}) {
  // Con un fallo del catálogo los cursos próximos, que se leen aparte, se siguen viendo
  const subjects = bandSubjects(
    catalog.status === 'ready' ? catalog.value : { subjects: [] },
    upcoming,
  );
  return (
    <section
      id={SECTION_IDS.subjects}
      aria-labelledby="materias-titulo"
      aria-busy={catalog.status === 'loading' || undefined}
      data-subjects={catalog.status}
      className="po-section"
    >
      <div className="po-container">
        <SectionHead id="materias-titulo" title={copy.title} intro={copy.intro} />
        {catalog.status === 'loading' ? (
          <p role="status" className="po-text">
            {copy.loading}
          </p>
        ) : null}
        {catalog.status === 'error' ? (
          <div role="alert">
            <h3 className="po-h3">{copy.errorTitle}</h3>
            <p className="po-text">{copy.errorText}</p>
            <button type="button" className="po-btn po-btn--ghost po-btn--sm" onClick={retry}>
              {copy.retry}
            </button>
          </div>
        ) : null}
        {subjects.length > 0 && catalog.status !== 'loading' ? (
          <ul aria-label={copy.listLabel} className="po-subjects">
            {subjects.map((subject) => (
              <li key={subject.key}>
                <SubjectLink subject={subject} />
              </li>
            ))}
          </ul>
        ) : null}
        {subjects.length === 0 && catalog.status === 'ready' ? (
          <div>
            <h3 className="po-h3">{copy.emptyTitle}</h3>
            <p className="po-text">{copy.emptyText}</p>
            <Link to={accessLaneText.paths.signUp} className="po-btn po-btn--main po-btn--sm">
              {text.cta}
            </Link>
          </div>
        ) : null}
        <p className="po-subjects__all">
          <Link to={catalogPath} className="po-link">
            {text.catalogCta}
          </Link>
        </p>
      </div>
    </section>
  );
}
