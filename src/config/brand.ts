// Marca en un solo lugar (D-016, D-119). Cambiarla aquí cambia toda la app y el manifest. Studiare es
// la marca definitiva (respuesta 54 del cuestionario). La descripción y el texto de la imagen para
// compartir dependen de la audiencia de la construcción (G1, D-152). Pregrado es la de hoy. Los textos
// del ENARM se conservan para retomarlo.
import { audienceOfBuild, type Audience } from './audience.ts';

/** Qué dice Studiare de sí mismo en la pestaña, el manifest y las vistas previas, por audiencia */
export const BRAND_COPY: Record<Audience, { description: string; imageAlt: string }> = {
  pregrado: {
    description:
      'Studiare, el entorno de estudio para ciencias básicas de medicina. Clases en video, cuestionarios, apuntes y repaso espaciado en un solo lugar.',
    imageAlt: 'Studiare, el entorno de estudio para ciencias básicas de medicina',
  },
  enarm: {
    description:
      'Studiare, la plataforma para preparar el ENARM. Repaso espaciado, simuladores tipo ENARM y seguimiento de tu técnica de examen.',
    imageAlt: 'Studiare, la plataforma para preparar el ENARM',
  },
};

const copy = BRAND_COPY[audienceOfBuild()];

export const BRAND = {
  name: 'Studiare',
  shortName: 'Studiare',
  description: copy.description,
  imageAlt: copy.imageAlt,
  // Deben coincidir con --enarm-primary y --enarm-canvas del modo claro de src/ui/tokens.css. Lo
  // vigila src/config/brand.test.ts
  themeColor: '#01337a',
  backgroundColor: '#ffffff',
} as const;
