// Las cifras. Los años y los alumnos salen de figures.ts, y las clases y las unidades del catálogo que la portada ya cargó.
// Sin catálogo quedan las dos del equipo
import { useRef } from 'react';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import { landingLaneText } from '@/i18n/lanes/landing';
import { useCountUp, useOnScreen } from './hooks';
import { SectionHead } from './SectionHead';
import { SECTION_IDS } from './sections';
import { catalogFigures, STUDENTS_BASE, teachingYears } from './figures';

const text = landingLaneText.pregrado.stats;

function Figure({
  name,
  value,
  label,
  active,
}: {
  name: string;
  value: number;
  label: string;
  active: boolean;
}) {
  const shown = useCountUp(value, active);
  return (
    <li className="po-stats__item" data-stat={name}>
      {/* Quien usa lector de pantalla oye la cifra final y no el conteo */}
      <span className="sr-only">{`${value.toLocaleString('es-MX')} ${label}`}</span>
      <span aria-hidden className="po-stats__number">
        {shown.toLocaleString('es-MX')}
      </span>
      <span aria-hidden className="po-stats__label">
        {label}
      </span>
    </li>
  );
}

export function Stats({ catalog, now }: { catalog: StoreCatalog | null; now?: Date }) {
  const ref = useRef<HTMLUListElement>(null);
  const active = useOnScreen(ref, 0.4);
  const years = teachingYears(now);
  const published = catalogFigures(catalog);
  return (
    <section
      id={SECTION_IDS.stats}
      aria-labelledby="cifras-titulo"
      className="po-section po-section--tight"
    >
      <div className="po-container">
        <SectionHead id="cifras-titulo" title={text.title} intro={text.intro} align="start" />
        <ul ref={ref} className="po-stats">
          <Figure name="years" value={years} label={text.years(years)} active={active} />
          <Figure name="students" value={STUDENTS_BASE} label={text.students} active={active} />
          {published ? (
            <>
              <Figure
                name="lessons"
                value={published.lessons}
                label={text.lessons(published.lessons)}
                active={active}
              />
              <Figure
                name="units"
                value={published.units}
                label={text.units(published.units, published.subjects)}
                active={active}
              />
            </>
          ) : null}
        </ul>
      </div>
    </section>
  );
}
