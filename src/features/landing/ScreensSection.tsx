// Sección Así se ve por dentro de la portada de pregrado. Muestra capturas reales del sitio publicado, que toma
// scripts/landing-captures.ts sin cuenta y sin precios. Las medidas y la fecha salen de realScreens.json, que ese
// script escribe. Sin capturas no pinta nada
import { landingLaneText } from '@/i18n/lanes/landing';
import manifest from './realScreens.json';

const text = landingLaneText.pregrado.screens;

export type RealShotId = keyof typeof text.shots;
export interface RealShot {
  id: string;
  file: string;
  width: number;
  height: number;
}

const isKnown = (id: string): id is RealShotId => Object.hasOwn(text.shots, id);

/** La captura vive en public/portada/capturas y se pide con la base de publicación de la app */
const shotSrc = (file: string) => `${import.meta.env.BASE_URL}portada/capturas/${file}`;

const longDate = (isoDay: string): string =>
  new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${isoDay}T12:00:00Z`),
  );

export function ScreensSection({
  shots = manifest.shots,
  capturedOn = manifest.capturedOn,
}: {
  shots?: readonly RealShot[];
  capturedOn?: string;
}) {
  const known = shots.flatMap((shot) => (isKnown(shot.id) ? [{ ...shot, id: shot.id }] : []));
  if (known.length === 0) return null;
  return (
    <section
      id="capturas"
      aria-labelledby="capturas-titulo"
      className="lm-section lm-section--paper lm-section--joined"
    >
      <div className="ld-container">
        <h2 id="capturas-titulo" className="lm-title">
          {text.title}
        </h2>
        <p className="lm-lead">{text.intro}</p>
        <ul className="lm-shots">
          {known.map((shot) => (
            <li key={shot.id} className={`lm-shot lm-shot--${shot.id}`}>
              <figure>
                <img
                  src={shotSrc(shot.file)}
                  alt={text.shots[shot.id].alt}
                  width={shot.width}
                  height={shot.height}
                  loading="lazy"
                  decoding="async"
                />
                <figcaption>{text.shots[shot.id].caption}</figcaption>
              </figure>
            </li>
          ))}
        </ul>
        <p className="lm-shots-note">{text.capturedNote(longDate(capturedOn))}</p>
      </div>
    </section>
  );
}
