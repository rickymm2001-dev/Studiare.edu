// Sección Instructores de la portada de pregrado. Una tarjeta por persona con su foto, o sus iniciales si todavía no
// hay foto, su nombre y la materia que imparte. Sin lista o con la bandera landingInstructors apagada no pinta nada. La
// portada no la monta desde el 14 de diciembre de 2026, cuando Ricardo la tachó. Se conserva vestida con portada/portada.css
import { isFeatureEnabled } from '@/config/featureFlags';
import { landingLaneText } from '@/i18n/lanes/landing';
import { initialsOf, LANDING_INSTRUCTORS, type LandingInstructor } from './instructors';
import { SectionHead } from './portada/SectionHead';

const text = landingLaneText.pregrado.instructors;

/** La foto vive en public/portada y se pide con la base de publicación de la app */
const photoSrc = (file: string) => `${import.meta.env.BASE_URL}portada/${file}`;

export function InstructorsSection({
  instructors = LANDING_INSTRUCTORS,
  enabled = isFeatureEnabled('landingInstructors'),
}: {
  instructors?: readonly LandingInstructor[];
  enabled?: boolean;
}) {
  if (!enabled || instructors.length === 0) return null;
  return (
    <section
      id="instructores"
      aria-labelledby="instructores-titulo"
      className="po-section po-section--joined"
    >
      <div className="po-container">
        <SectionHead id="instructores-titulo" title={text.title} intro={text.intro} align="start" />
        <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {instructors.map((instructor) => (
            <li key={instructor.id} className="po-card flex items-center gap-4 p-5">
              {instructor.photo ? (
                <img
                  src={photoSrc(instructor.photo.file)}
                  alt={instructor.photo.alt}
                  width={96}
                  height={96}
                  loading="lazy"
                  decoding="async"
                  className="size-18 flex-none rounded-full object-cover"
                />
              ) : (
                <span
                  className="grid size-18 flex-none place-items-center rounded-full bg-primary-soft text-2xl font-bold text-heading"
                  aria-hidden
                >
                  {initialsOf(instructor.name)}
                </span>
              )}
              <div className="min-w-0">
                <h3 className="po-h3">{instructor.name}</h3>
                <p className="po-text">{instructor.area}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
