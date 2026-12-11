// Sección «Quiénes somos» de la portada. Una tarjeta por instructor con perfil publicado, con su foto grande (o sus
// iniciales si no subió foto), su nombre, su línea y el enlace a su perfil. La portada la baja aparte (import
// dinámico) y solo con la bandera instructorProfiles prendida, así no pesa en el JavaScript inicial.
// Sin instructores publicados la sección no se pinta, para no dejar un hueco. Un fallo tampoco estorba a la portada.
// onShown avisa a la portada que la sección sí salió, y solo entonces la barra enseña su enlace
import { useEffect } from 'react';
import { Link } from 'react-router';
import { useLoaded } from '@/features/store/useLoaded';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { initialsOf } from '@/ui/components/initials';
import { defaultLoadInstructors, type LoadInstructors } from './loaders';
import { instructorPath, TEAM_SECTION_ID } from './paths';

const text = instructorsLaneText.landing;

export function InstructorsSection({
  load = defaultLoadInstructors,
  onShown,
}: {
  load?: LoadInstructors;
  /** Se llama una vez cuando la sección se pinta con al menos un perfil */
  onShown?: () => void;
}) {
  const { state } = useLoaded(load);
  const instructors = state.status === 'ready' && state.value.ok ? state.value.instructors : [];
  const shown = instructors.length > 0;
  useEffect(() => {
    if (shown) onShown?.();
  }, [shown, onShown]);
  // Mientras carga, con un fallo o sin instructores no se pinta nada, para no mover la portada ni dejar un hueco
  if (!shown) return null;
  return (
    <section id={TEAM_SECTION_ID} aria-labelledby="quienes-somos-titulo" className="lm-section">
      <div className="ld-container">
        <h2 id="quienes-somos-titulo" className="lm-title">
          {text.title}
        </h2>
        <p className="lm-lead">{text.intro}</p>
        <ul
          aria-label={text.listLabel}
          className="m-0 mt-8 grid list-none grid-cols-2 gap-4 p-0 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4"
        >
          {instructors.map((instructor) => (
            <li key={instructor.slug}>
              <Link
                to={instructorPath(instructor.slug)}
                aria-label={text.openProfile(instructor.displayName)}
                className="group flex h-full flex-col overflow-hidden rounded-[10px] border border-line bg-surface hover:border-indicator"
              >
                {instructor.photoUrl ? (
                  <img
                    src={instructor.photoUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    data-team-photo
                    className="aspect-square w-full bg-muted object-cover"
                  />
                ) : (
                  <span
                    aria-hidden
                    data-team-initials
                    className="flex aspect-square w-full items-center justify-center bg-muted text-5xl font-bold text-fg sm:text-6xl"
                  >
                    {initialsOf(instructor.displayName)}
                  </span>
                )}
                <span className="flex flex-1 flex-col gap-1 p-4">
                  <span className="font-bold text-heading group-hover:underline">
                    {instructor.displayName}
                  </span>
                  {instructor.tagline ? (
                    <span className="text-sm text-fg-muted">{instructor.tagline}</span>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
