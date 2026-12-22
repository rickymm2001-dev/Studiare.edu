// Quién es el responsable que firman el aviso de privacidad y los términos. Desde G2 (plan de pregrado,
// 4.9) el responsable es una persona física y no una empresa, y lo mismo vale para la política de
// devoluciones y el acuerdo de promotores. Su nombre, su domicilio y los correos son públicos por diseño,
// porque la ley obliga a decirlos. Se fijan al publicar la página con VITE_LEGAL_NAME (el nombre completo
// de esa persona), VITE_LEGAL_ADDRESS, VITE_PRIVACY_EMAIL y VITE_SUPPORT_EMAIL. Sin ellos la app no
// inventa nada. El alumno lee un texto neutro en su lugar y el abogado ve la marca de lo que falta
// (src/features/legal/fillLegal.ts). Los datos que G2 todavía no tiene, como el régimen fiscal, el
// WhatsApp de soporte o el dominio, no tienen variable aquí. Quedan como marcas pendientes en
// src/i18n/legalDocs.ts y se cablean cuando existan.
import { parsePublicEmail, readSupportEmail } from './support.ts';

/**
 * Versión del aviso de privacidad que acepta el alumno. Cambia cuando cambia el texto. Las versiones se
 * comparan como texto (src/data/usecases/profile.ts), así que cada versión nueva tiene que quedar
 * después de la anterior al ordenarlas. Una segunda versión del mismo día lleva una letra al final,
 * como 2026-10-15b, que queda después de 2026-10-15 y antes de 2026-10-16. Quien aceptó una versión
 * anterior ve el aviso de que cambió (NoticeUpdateNotice). El orden de las que hubo es 2026-10-14,
 * 2026-10-14b (B9), 2026-10-15 (el primer borrador de B16, ya publicado en main) y 2026-10-15b, el
 * texto de B16 que lo reemplaza. Se dejó con letra, y no con 2026-10-16, para que quien aceptó el
 * primer borrador lo vuelva a aceptar sin saltar de día. Después viene 2026-10-21, el de B15, que suma el
 * permiso Medición de uso, a PostHog, a Sentry y a los recordatorios por correo, y 2026-10-22, el de B17, que
 * nombra a Cloudflare, a GitHub como quien aloja la página y al componente de Stripe de Apple Pay y Google Pay, y
 * 2026-10-22b, el de B18, segunda versión del mismo día, que suma la encuesta de los primeros días.
 * G2 reescribió el aviso para pregrado y para una persona física con fecha del 8 de diciembre de 2026, y
 * dejó este valor como está, porque el plan pide que este archivo solo cambie en comentarios. Subirlo a
 * 2026-12-08 (queda después de todas las anteriores) es el cambio de una línea que hace que cada alumno
 * acepte el texto nuevo. Falta que Ricardo lo decida (docs/legal/CAMBIOS-G2.md).
 * 2026-12-14 suma el registro anticipado de un curso (nombre, correo, motivo, el correo con el código de
 * descuento y la baja). Ricardo pidió actualizar el aviso ese día junto con el registro, y con eso quien ya
 * aceptó una versión anterior ve el aviso de que cambió y acepta también el texto de G2. 2026-12-15 suma el nombre
 * completo y la universidad de la cuenta, opcionales, y lo que un instructor pone en su perfil, con su disciplina, su
 * cédula profesional y su fecha de nacimiento, que no se publica. 2026-12-15b, segunda versión del mismo día, suma la
 * encuesta de exalumnos y la publicación de sus reseñas (docs/RESENAS_EXALUMNOS.md). 2026-12-21 fue un borrador que no
 * se publicó. 2026-12-22 suma las fechas importantes del Calendario, que el instructor de la materia ve con el nombre
 * completo del alumno si él lo acepta, nombra a Mercado Pago y pone los plazos de respuesta a los derechos ARCO
 * (docs/legal/REVISION_CALENDARIO_Y_REGALIA.md)
 */
export const PRIVACY_NOTICE_VERSION = '2026-12-22';

export interface LegalIdentity {
  /** Razón social del responsable */
  name: string | null;
  address: string | null;
  /** Correo de ayuda. Lo usan los términos para cobros, garantía y quejas */
  email: string | null;
  /**
   * Correo de privacidad, para los derechos sobre los datos. Sin VITE_PRIVACY_EMAIL es el de ayuda, así
   * un solo buzón sirve para los dos
   */
  privacyEmail: string | null;
}

/** Texto de una línea, sin caracteres de control ni marcas que se puedan confundir con código */
function cleanLine(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value
    .replace(/\p{Cc}/gu, '')
    .replace(/[<>]/g, '')
    .trim();
  return text.length >= 3 && text.length <= max ? text : null;
}

export function readLegalIdentity(env: Record<string, unknown> = import.meta.env): LegalIdentity {
  const support = readSupportEmail(env);
  return {
    name: cleanLine(env.VITE_LEGAL_NAME, 120),
    address: cleanLine(env.VITE_LEGAL_ADDRESS, 240),
    email: support,
    privacyEmail: parsePublicEmail(env.VITE_PRIVACY_EMAIL) ?? support,
  };
}
