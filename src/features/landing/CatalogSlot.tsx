// El lugar del catálogo en la portada de venta de pregrado (G1). Hoy muestra un aviso de Próximamente,
// sin ningún dato de producto ni precio. Los tres niveles de compra los explica la sección que lo contiene. Con la tienda (C2) lee la vitrina y,
// si trae al menos una materia, muestra las reales con su precio (que sale de product_prices). Si falla, no hay
// servidor o viene vacía, conserva el aviso de Próximamente. La vitrina se baja con import dinámico, para que
// ni Supabase ni la capa de datos entren al JavaScript inicial de la portada. No inventa materias ni cifras
import { CalendarClock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { loadLandingSubjects } from './loadSubjects';
import { lessonCount } from '@/features/store/counts';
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
        <ul className="ld-levels ld-subjects m-0 list-none p-0" aria-label={catalog.subjectsLabel}>
          {subjects.map((subject) => (
            <li key={subject.id} className="ld-level">
              <h3>{subject.title}</h3>
              <p>{subject.description}</p>
              <p className="ld-level-meta">
                {contentLaneText.store.counts(subject.blocks.length, lessonCount(subject))}
              </p>
              <p className="ld-level-price">
                {subject.offer ? (
                  <>
                    <span className="ld-level-price-label">
                      {contentLaneText.store.wholeSubjectLabel}
                    </span>
                    <span>{t.billing.price(subject.offer.priceMxn)}</span>
                  </>
                ) : (
                  contentLaneText.store.notForSale
                )}
              </p>
            </li>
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
