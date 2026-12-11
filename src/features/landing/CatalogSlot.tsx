// El lugar del catálogo en la portada de venta de pregrado (G1). Hoy muestra un aviso de Próximamente,
// sin ningún dato de producto ni precio. Los tres niveles de compra los explica la sección que lo contiene. Con la tienda (C2) lee la vitrina y,
// si trae al menos una materia, muestra las reales con sus bloques y el precio de cada nivel que tenga oferta
// (todos salen de product_prices). Cada bloque y cada materia llevan a su ficha de la tienda. Si falla, no hay
// servidor o viene vacía, conserva el aviso de Próximamente. La vitrina se baja con import dinámico, para que
// ni Supabase ni la capa de datos entren al JavaScript inicial de la portada. No inventa materias ni cifras
import { ArrowRight, CalendarClock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { loadLandingSubjects } from './loadSubjects';
import { lessonCount } from '@/features/store/counts';
import { blockPath, subjectPath } from '@/features/store/paths';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import { contentLaneText } from '@/i18n/lanes/content';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { Badge } from '@/ui/components/badge';
import { defaultLoadUpcoming, type LoadUpcoming } from '@/features/waitlist/loaders';
import { LandingUpcomingCourses } from '@/features/waitlist/UpcomingCourses';
import { useUpcomingCourses } from '@/features/waitlist/useUpcomingCourses';

const text = landingLaneText.pregrado;

/** Una materia con sus bloques. Cada precio sale de la vitrina (product_prices) y sin oferta no se inventa nada */
function SubjectCard({ subject }: { subject: StoreSubject }) {
  const catalog = text.catalog;
  const store = contentLaneText.store;
  return (
    <li className="ld-level lm-subject">
      <h3>{subject.title}</h3>
      {subject.description ? <p>{subject.description}</p> : null}
      <p className="ld-level-meta">{store.counts(subject.blocks.length, lessonCount(subject))}</p>
      {subject.blocks.length > 0 ? (
        <ol className="lm-blocks" aria-label={catalog.blocksLabel(subject.title)}>
          {subject.blocks.map((block) => (
            <li key={block.id} className="lm-block">
              <Link to={blockPath(subject.slug, block.slug)} className="lm-block-title">
                {block.title}
              </Link>
              <span className="lm-block-meta">{catalog.blockLessons(block.lessons.length)}</span>
              {block.offer ? (
                <span className="lm-block-price">{t.billing.price(block.offer.priceMxn)}</span>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      <p className="ld-level-price">
        {subject.offer ? (
          <>
            <span className="ld-level-price-label">{store.wholeSubjectLabel}</span>
            <span>{t.billing.price(subject.offer.priceMxn)}</span>
          </>
        ) : (
          store.notForSale
        )}
      </p>
      <Link
        to={subjectPath(subject.slug)}
        className="lm-subject-link"
        aria-label={catalog.seeSubjectFor(subject.title)}
      >
        {store.seeDetails}
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </li>
  );
}

export function CatalogSlot({
  load = loadLandingSubjects,
  loadUpcoming = defaultLoadUpcoming,
}: {
  load?: () => Promise<StoreSubject[]>;
  /** Los cursos próximos con registro anticipado. Llegan vacíos con la bandera apagada o sin servidor */
  loadUpcoming?: LoadUpcoming;
}) {
  const catalog = text.catalog;
  const upcoming = useUpcomingCourses(loadUpcoming);
  const [subjects, setSubjects] = useState<StoreSubject[]>([]);
  useEffect(() => {
    let stopped = false;
    load().then(
      (found) => {
        if (!stopped) setSubjects(found);
      },
      () => undefined,
    );
    return () => {
      stopped = true;
    };
  }, [load]);

  if (subjects.length > 0) {
    return (
      <div id="catalogo-contenido" data-catalog-slot="">
        <ul
          className="ld-levels ld-subjects lm-catalog m-0 list-none p-0"
          aria-label={catalog.subjectsLabel}
        >
          {subjects.map((subject) => (
            <SubjectCard key={subject.id} subject={subject} />
          ))}
        </ul>
        <LandingUpcomingCourses courses={upcoming} />
        <Link to={accessLaneText.paths.signUp} className="ld-btn ld-btn--navy mt-6 self-start">
          {text.cta}
        </Link>
      </div>
    );
  }
  return (
    <div id="catalogo-contenido" data-catalog-slot="">
      <div className="ld-catalog-empty" role="status">
        <Badge variant="info" className="self-start">
          <CalendarClock aria-hidden className="size-3.5" />
          {catalog.placeholderBadge}
        </Badge>
        <h3>{catalog.placeholderTitle}</h3>
        <p>{catalog.placeholderText}</p>
        <Link to={accessLaneText.paths.signUp} className="ld-btn ld-btn--navy self-start">
          {text.cta}
        </Link>
      </div>
      <LandingUpcomingCourses courses={upcoming} />
    </div>
  );
}
