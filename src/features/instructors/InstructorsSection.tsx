// Sección Instructores de la portada. Foto, nombre y enlace al perfil de cada instructor con perfil publicado. La portada
// la baja aparte (import dinámico) y solo con la bandera instructorProfiles prendida, así no pesa en el JavaScript inicial.
// Sin instructores publicados la sección no se pinta, para no dejar un hueco. Un fallo tampoco estorba a la portada
import { Link } from 'react-router';
import { useLoaded } from '@/features/store/useLoaded';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { InstructorPhoto } from './InstructorPhoto';
import { defaultLoadInstructors, type LoadInstructors } from './loaders';
import { instructorPath } from './paths';

const text = instructorsLaneText.landing;

export function InstructorsSection({ load = defaultLoadInstructors }: { load?: LoadInstructors }) {
  const { state } = useLoaded(load);
  // Mientras carga, con un fallo o sin instructores no se pinta nada, para no mover la portada ni dejar un hueco
  if (state.status !== 'ready' || !state.value.ok || state.value.instructors.length === 0) {
    return null;
  }
  const instructors = state.value.instructors;
  return (
    <section id="instructores" aria-labelledby="instructores-titulo" className="po-section">
      <div className="po-container">
        <h2 id="instructores-titulo" className="po-title">
          {text.title}
        </h2>
        <p className="po-lead mt-4">{text.intro}</p>
        <ul
          aria-label={text.listLabel}
          className="m-0 mt-6 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4"
        >
          {instructors.map((instructor) => (
            <li key={instructor.slug}>
              <Link
                to={instructorPath(instructor.slug)}
                aria-label={text.openProfile(instructor.displayName)}
                className="flex h-full min-h-11 flex-col items-center gap-3 rounded-[10px] border border-line bg-surface p-5 text-center hover:border-indicator"
              >
                <InstructorPhoto
                  name={instructor.displayName}
                  url={instructor.photoUrl}
                  className="size-24 text-2xl"
                />
                <span className="font-bold text-heading">{instructor.displayName}</span>
                {instructor.tagline ? (
                  <span className="text-sm text-fg-muted">{instructor.tagline}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
