// La franja de materias de la portada. Sale del catálogo real, las materias publicadas y los cursos que el servidor
// anuncia como próximos, y cada una lleva a su ficha o a su registro anticipado. Antes era una lista fija que no
// coincidía con lo que se vende. La lista fija queda solo como respaldo si el catálogo no carga, y ahí va sin enlaces
// porque no se sabe qué existe. Mientras carga guarda su lugar, y si el servidor no trae nada la franja no se pinta
import { Link } from 'react-router';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { subjectPath } from '@/features/store/paths';
import type { Loaded } from '@/features/store/useLoaded';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { landingLaneText } from '@/i18n/lanes/landing';
import { bandSubjects } from './landingData';

const text = landingLaneText.pregrado;

/** Arriba de esto las materias ya no caben en un renglón de escritorio y la franja las acomoda en varios */
const ONE_ROW_MAX = 5;

function Soon() {
  return <span className="lm-band__soon"> {text.subjectSoon}</span>;
}

export function SubjectsBand({
  state,
  upcoming,
}: {
  state: Loaded<StoreCatalog>;
  upcoming: readonly UpcomingCourse[];
}) {
  const subjects = state.status === 'ready' ? bandSubjects(state.value, upcoming) : [];
  if (state.status === 'ready' && subjects.length === 0) return null;
  const count = state.status === 'error' ? text.subjectsFallback.length : subjects.length;

  return (
    <section
      aria-labelledby="materias-titulo"
      aria-busy={state.status === 'loading'}
      data-subjects-band={state.status}
      className="lm-band"
    >
      <div className="ld-container">
        <h2 id="materias-titulo" className="sr-only">
          {text.subjectsLabel}
        </h2>
        {state.status === 'loading' ? (
          <ul aria-hidden className="lm-band__list">
            {[0, 1, 2].map((n) => (
              <li key={n} className="lm-band__bone" />
            ))}
          </ul>
        ) : (
          <ul className={`lm-band__list${count > ONE_ROW_MAX ? ' lm-band__list--wrap' : ''}`}>
            {state.status === 'error'
              ? text.subjectsFallback.map(([subject, soon]) => (
                  <li key={subject}>
                    {subject}
                    {soon ? <Soon /> : null}
                  </li>
                ))
              : subjects.map((subject) => (
                  <li key={subject.key}>
                    <Link
                      to={subject.soon ? waitlistPath(subject.slug) : subjectPath(subject.slug)}
                    >
                      {subject.title}
                    </Link>
                    {subject.soon ? <Soon /> : null}
                  </li>
                ))}
          </ul>
        )}
      </div>
    </section>
  );
}
