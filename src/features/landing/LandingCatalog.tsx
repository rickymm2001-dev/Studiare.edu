// Catálogo con precios de la portada (rediseño de Ricardo del 13 de diciembre de 2026). Una fila de tres tarjetas
// por materia: dos materias reales del catálogo público con su precio por clase y por curso completo, los dos de la
// base, y al final lo que viene. Si el servidor devuelve un curso próximo va ese, con su registro anticipado, y si
// no, la materia próxima sin enlace. Arriba va el botón para ver todos y abajo el enlace para ver más. Cargando
// muestra esqueletos, sin cursos dice Próximamente y con un fallo explica qué pasó y deja volver a intentar, sin
// romper la página. Conserva [data-catalog-slot] para las pruebas. Ningún precio ni porcentaje se escribe aquí
import { ArrowRight, CalendarClock } from 'lucide-react';
import { useMemo, type CSSProperties } from 'react';
import { Link } from 'react-router';
import logoUrl from '@/assets/brand/studiare-logo.png';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import { catalogPath, subjectPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { defaultLoadUpcoming, type LoadUpcoming } from '@/features/waitlist/loaders';
import { useUpcomingCourses } from '@/features/waitlist/useUpcomingCourses';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { Badge } from '@/ui/components/badge';
import {
  FEATURED_CARDS,
  pickFeaturedSubjects,
  subjectPrices,
  type LoadLandingCatalog,
} from './landingData';

const text = landingLaneText.pregrado;
const copy = text.catalog;
const mark = { backgroundImage: `url(${logoUrl})` } as CSSProperties;

function SubjectCard({ subject }: { subject: StoreSubject }) {
  const prices = subjectPrices(subject);
  const meta = [
    copy.cardLessons(prices.lessons),
    copy.cardQuiz,
    ...(prices.full ? [copy.cardAccess(prices.full.accessMonths)] : []),
  ];
  return (
    <li className="lm-course" data-subject-card="">
      <h3 className="lm-course__title">
        <span className="ld-mark lm-course__mark" style={mark} aria-hidden />
        <Link to={subjectPath(subject.slug)}>{subject.title}</Link>
      </h3>
      <p className="lm-course__meta">{meta.join(' · ')}</p>
      {prices.any ? (
        <dl className="lm-course__prices">
          {prices.lesson ? (
            <div>
              <dt>{prices.lesson.from ? copy.perLessonFrom : copy.perLesson}</dt>
              <dd>{t.billing.price(prices.lesson.priceMxn)}</dd>
            </div>
          ) : null}
          {prices.full ? (
            <div>
              <dt>{copy.fullCourse}</dt>
              <dd>{t.billing.price(prices.full.priceMxn)}</dd>
            </div>
          ) : prices.block ? (
            <div>
              <dt>{copy.perBlockFrom}</dt>
              <dd>{t.billing.price(prices.block.priceMxn)}</dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p className="lm-course__none">{copy.notForSale}</p>
      )}
    </li>
  );
}

/** La materia que viene, cuando el servidor todavía no tiene un curso próximo con registro. Sin enlace ni promesa */
function SoonSubjectCard() {
  return (
    <li className="lm-course" data-soon-subject="">
      <h3 className="lm-course__title">
        <span className="ld-mark lm-course__mark" style={mark} aria-hidden />
        <span>{copy.soonSubject}</span>
      </h3>
      <p className="lm-course__meta lm-course__meta--soon">{copy.soon}</p>
    </li>
  );
}

function UpcomingCard({ course }: { course: UpcomingCourse }) {
  return (
    <li className="lm-course" data-upcoming-course="">
      <h3 className="lm-course__title">
        <span className="ld-mark lm-course__mark" style={mark} aria-hidden />
        <Link to={waitlistPath(course.slug)}>{course.title}</Link>
      </h3>
      <p className="lm-course__meta lm-course__meta--soon">{copy.soon}</p>
      <p className="lm-course__early">
        {copy.earlyLead}
        {course.discountPct > 0 ? (
          <>
            {' '}
            <br />
            {copy.earlyJoin} <strong>{copy.earlyDiscount(course.discountPct)}</strong>
          </>
        ) : null}
      </p>
    </li>
  );
}

function CardSkeleton() {
  return (
    <li className="lm-course lm-course--loading">
      <span className="lm-course__bone" style={{ width: '55%' }} />
      <span className="lm-course__bone" style={{ width: '80%' }} />
      <span className="lm-course__bone" style={{ width: '45%', height: '2.25rem' }} />
    </li>
  );
}

export function LandingCatalog({
  load,
  loadUpcoming = defaultLoadUpcoming,
}: {
  load: LoadLandingCatalog;
  /** Se pasa en pruebas. Por omisión lee los cursos próximos del servidor */
  loadUpcoming?: LoadUpcoming;
}) {
  const { state, retry } = useLoaded(load);
  const upcoming = useUpcomingCourses(loadUpcoming).slice(0, 1);
  const catalog = state.status === 'ready' ? state.value : null;
  const subjects = useMemo(() => (catalog ? pickFeaturedSubjects(catalog) : []), [catalog]);

  return (
    <section id="catalogo" aria-labelledby="catalogo-titulo" className="lm-section">
      <div className="ld-container">
        <h2 id="catalogo-titulo" className="lm-title lm-title--wide">
          {copy.title}
        </h2>
        <div className="lm-catalog__head">
          <p className="lm-lead lm-catalog__lead">
            {copy.intro}
            <br />
            {copy.perks}
          </p>
          <Link to={catalogPath} className="ld-btn ld-btn--navy lm-btn-main">
            {copy.all}
            <ArrowRight aria-hidden className="lm-btn-main__arrow size-5" />
          </Link>
        </div>
        <div data-catalog-slot="" className="lm-catalog">
          {state.status === 'loading' ? (
            <div role="status">
              <span className="sr-only">{copy.loading}</span>
              <ul aria-hidden className="lm-courses">
                {Array.from({ length: FEATURED_CARDS }, (_, n) => (
                  <CardSkeleton key={n} />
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
              </div>
            </div>
          ) : null}
          {catalog !== null && subjects.length === 0 && upcoming.length === 0 ? (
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
          {catalog !== null && subjects.length + upcoming.length > 0 ? (
            <>
              <ul aria-label={copy.regionLabel} className="lm-courses">
                {subjects.map((subject) => (
                  <SubjectCard key={subject.id} subject={subject} />
                ))}
                {upcoming.map((course) => (
                  <UpcomingCard key={course.slug} course={course} />
                ))}
                {upcoming.length === 0 && subjects.length > 0 ? <SoonSubjectCard /> : null}
              </ul>
              <p className="lm-catalog__more">
                <Link to={catalogPath}>{copy.more}</Link>
              </p>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
