// Sección Instructores de la portada de pregrado. Una tarjeta por persona con su foto, o sus iniciales si todavía no
// hay foto, su nombre y la materia que imparte. Sin lista o con la bandera landingInstructors apagada no pinta nada
import { isFeatureEnabled } from '@/config/featureFlags';
import { landingLaneText } from '@/i18n/lanes/landing';
import { initialsOf, LANDING_INSTRUCTORS, type LandingInstructor } from './instructors';

const text = landingLaneText.pregrado.instructors;

/** La foto vive en public/landing y se pide con la base de publicación de la app */
const photoSrc = (file: string) => `${import.meta.env.BASE_URL}landing/${file}`;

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
      className="lm-section lm-section--joined"
    >
      <div className="ld-container">
        <h2 id="instructores-titulo" className="lm-title">
          {text.title}
        </h2>
        <p className="lm-lead">{text.intro}</p>
        <ul className="lm-instructors">
          {instructors.map((instructor) => (
            <li key={instructor.id} className="lm-instructor">
              {instructor.photo ? (
                <img
                  src={photoSrc(instructor.photo.file)}
                  alt={instructor.photo.alt}
                  width={96}
                  height={96}
                  loading="lazy"
                  decoding="async"
                  className="lm-instructor__photo"
                />
              ) : (
                <span className="lm-instructor__photo lm-instructor__initials" aria-hidden>
                  {initialsOf(instructor.name)}
                </span>
              )}
              <div className="min-w-0">
                <h3>{instructor.name}</h3>
                <p>{instructor.area}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
