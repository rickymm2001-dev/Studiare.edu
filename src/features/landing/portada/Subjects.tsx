// Las materias de la portada. Salen del catálogo que ya se cargó, cada una lleva a su curso en la tienda y cuenta lo que
// trae. La tira de abajo es su temario a escala, un tramo por unidad y más largo entre más clases tiene. Los cursos que el
// servidor anuncia como próximos van al final, marcados, y llevan a su registro anticipado. Aquí no se escribe ninguna
// materia ni ningún precio
import { ArrowRight } from 'lucide-react';
import { useRef, type CSSProperties } from 'react';
import { Link } from 'react-router';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { catalogPath, coursePath } from '@/features/store/paths';
import type { Loaded } from '@/features/store/useLoaded';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { bandSubjects, type BandSubject } from '../landingData';
import { useOnScreen } from './hooks';
import { SectionHead } from './SectionHead';
import { SECTION_IDS } from './sections';

const text = landingLaneText.pregrado;
const copy = text.subjects;

/** Los lugares que se reservan mientras llega el catálogo, para que la página no brinque */
const PLACEHOLDERS = ['a', 'b', 'c', 'd', 'e', 'f'] as const;

/** Una unidad de la tira, con cuántas clases trae */
interface StripUnit {
  id: string;
  lessons: number;
}

function SubjectLink({
  subject,
  units,
}: {
  subject: BandSubject;
  /** Vacío en los cursos próximos, que todavía no tienen temario */
  units: readonly StripUnit[];
}) {
  return (
    <Link
      to={subject.soon ? waitlistPath(subject.slug) : coursePath(subject.slug)}
      className="po-subjects__item"
    >
      <span className="po-subjects__title">
        <span className="po-subjects__name">{subject.title}</span>
        {subject.soon ? <span className="po-tag po-subjects__soon">{copy.soon}</span> : null}
      </span>
      <span className="po-subjects__count">
        {subject.soon ? copy.soonHint : copy.count(subject.lessons, subject.units)}
      </span>
      <ArrowRight aria-hidden className="po-subjects__arrow" />
      <span aria-hidden data-empty={units.length === 0 || undefined} className="po-subjects__strip">
        {units.map((unit, index) => (
          <span
            key={unit.id}
            style={{ flexGrow: Math.max(unit.lessons, 1), '--po-i': index } as CSSProperties}
          />
        ))}
      </span>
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
  const body = useRef<HTMLDivElement>(null);
  const seen = useOnScreen(body, 0.15);
  // Con un fallo del catálogo los cursos próximos, que se leen aparte, se siguen viendo
  const published = catalog.status === 'ready' ? catalog.value : { subjects: [] };
  const subjects = bandSubjects(published, upcoming);
  const unitsOf = (key: string): StripUnit[] =>
    published.subjects
      .find((subject) => subject.id === key)
      ?.blocks.map((block) => ({ id: block.id, lessons: block.lessons.length })) ?? [];
  return (
    <section
      id={SECTION_IDS.subjects}
      aria-labelledby="materias-titulo"
      aria-busy={catalog.status === 'loading' || undefined}
      data-subjects={catalog.status}
      className="po-section po-section--tight po-section--open"
    >
      <div className="po-container">
        <SectionHead id="materias-titulo" title={copy.title} intro={copy.intro} />
        <div ref={body} className="po-subjects" data-seen={seen || undefined}>
          {catalog.status === 'loading' ? (
            <>
              <p role="status" className="sr-only">
                {copy.loading}
              </p>
              <div aria-hidden className="po-subjects__list">
                {PLACEHOLDERS.map((place) => (
                  <div key={place} className="po-subjects__cell">
                    <div className="po-subjects__item po-subjects__item--loading">
                      <span className="po-subjects__bar" />
                      <span className="po-subjects__bar" />
                      <span className="po-subjects__strip" />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : null}
          {catalog.status === 'error' ? (
            <div role="alert" className="po-subjects__message">
              <div>
                <h3 className="po-h3">{copy.errorTitle}</h3>
                <p className="po-text">{copy.errorText}</p>
              </div>
              <button type="button" className="po-btn po-btn--ghost po-btn--sm" onClick={retry}>
                {copy.retry}
              </button>
            </div>
          ) : null}
          {subjects.length > 0 && catalog.status !== 'loading' ? (
            <ul
              aria-label={copy.listLabel}
              data-pairs={subjects.length === 2 || subjects.length === 4 || undefined}
              className="po-subjects__list"
            >
              {subjects.map((subject) => (
                <li key={subject.key} className="po-subjects__cell">
                  <SubjectLink subject={subject} units={unitsOf(subject.key)} />
                </li>
              ))}
            </ul>
          ) : null}
          {subjects.length === 0 && catalog.status === 'ready' ? (
            <div className="po-subjects__message">
              <div>
                <h3 className="po-h3">{copy.emptyTitle}</h3>
                <p className="po-text">{copy.emptyText}</p>
              </div>
              <Link to={accessLaneText.paths.signUp} className="po-btn po-btn--main po-btn--sm">
                {text.cta}
              </Link>
            </div>
          ) : null}
        </div>
        <p className="po-subjects__all">
          <Link to={catalogPath} className="po-link">
            {text.catalogCta}
          </Link>
        </p>
      </div>
    </section>
  );
}
