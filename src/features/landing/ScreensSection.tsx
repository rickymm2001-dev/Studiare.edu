// Sección Todo tu estudio en una sola pantalla de la portada de pregrado (lámina 12 del rediseño de Ricardo, 14 de
// diciembre de 2026). Una sola imagen ancha de la pantalla de la clase, con marco redondo y sombra. La imagen es la
// que Ricardo puso en su lámina, con un cuadro de su clase de Glucólisis, y por ser una muestra lleva su leyenda
// visible. Vive en public/portada/capturas y se pide con la base de publicación de la app
import { landingLaneText } from '@/i18n/lanes/landing';
import { CLASS_VIEW_SHOT } from './classViewShot';

const text = landingLaneText.pregrado.screens;

const shotSrc = (file: string) => `${import.meta.env.BASE_URL}portada/capturas/${file}`;

export function ScreensSection() {
  return (
    <section
      id="capturas"
      aria-labelledby="capturas-titulo"
      className="lm-section lm-section--paper lm-view"
    >
      <div className="ld-container">
        <h2 id="capturas-titulo" className="lm-title lm-title--wide">
          {text.title}
        </h2>
        <p className="lm-lead lm-view__lead">{text.intro}</p>
        <figure className="lm-view__figure">
          <img
            src={shotSrc(CLASS_VIEW_SHOT.file)}
            alt={text.alt}
            width={CLASS_VIEW_SHOT.width}
            height={CLASS_VIEW_SHOT.height}
            loading="lazy"
            decoding="async"
          />
          <figcaption className="lm-note">{text.note}</figcaption>
        </figure>
      </div>
    </section>
  );
}
