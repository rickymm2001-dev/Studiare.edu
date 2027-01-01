// Las cifras, en dos recuadros de color sólido. El primero es del equipo, con los años y los alumnos de figures.ts. El
// segundo es lo publicado, contado del catálogo que la portada ya cargó, y sin catálogo no sale. Cuentan una sola vez, al
// asomar
import { useRef, useState } from 'react';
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
  const ref = useRef<HTMLDivElement>(null);
  const visible = useOnScreen(ref, 0.1);
  const [seen, setSeen] = useState(visible);
  if (visible && !seen) setSeen(true);
  const years = teachingYears(now);
  const published = catalogFigures(catalog);
  return (
    <section
      id={SECTION_IDS.stats}
      aria-labelledby="cifras-titulo"
      className="po-section po-section--tight po-stats"
    >
      <div className="po-container">
        <SectionHead id="cifras-titulo" title={text.title} intro={text.intro} align="start" />
        <div ref={ref} className="po-stats__groups">
          <ul className="po-stage po-stats__group">
            <Figure name="years" value={years} label={text.years(years)} active={seen} />
            <Figure name="students" value={STUDENTS_BASE} label={text.students} active={seen} />
          </ul>
          {published ? (
            <ul className="po-stage po-stage--2 po-stats__group">
              <Figure
                name="lessons"
                value={published.lessons}
                label={text.lessons(published.lessons)}
                active={seen}
              />
              <Figure
                name="units"
                value={published.units}
                label={text.units(published.units, published.subjects)}
                active={seen}
              />
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}
