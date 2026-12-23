// Textos de los cuatro permisos por finalidad (B14, 6.2 y 6.5 del plan de B14, y Medición de uso de B15,
// 1.2 del plan de B15, que el paso 0 deja escrita porque el tipo la pide). Fuera de t para que no
// entren al JavaScript inicial. Solo los importan SignupFields (Crear cuenta y Completa tu registro) y
// PrivacySection (Configuración, Privacidad), todas en pantallas diferidas. Una sola fuente, así el
// registro, Completa tu registro y Privacidad dicen lo mismo. Español de México con trato de tú, sin
// signos de exclamación y sin dos puntos en la prosa.
//
// La pista de la mejora dice todo lo que cubre el permiso (6.1). La calibración nocturna de la dificultad,
// el aviso a los médicos de opciones que casi nadie elige, la comparación con otros alumnos por
// percentiles, los reportes de fallas de la app y guardar el puntaje oficial. Los datos son seudónimos y
// no anónimos, y el texto lo dice así. Por eso la etiqueta es Mejora con tus datos sin nombre (10.6). Si
// el abogado prefiere conservar Mejora anónima, solo cambia esa etiqueta y las menciones del permiso en
// los textos de la app y del aviso, que el commit del nombre deja juntas para revertirlas.
import { isPregradoBuild } from '@/config/audience';
import type { ConsentPurposeSchema } from '@/data/schemas/common';
import type { z } from 'zod';

type ConsentPurpose = z.infer<typeof ConsentPurposeSchema>;

export const consentTexts = {
  /** Etiqueta y pista de cada permiso, en ese orden */
  purposes: {
    party: [
      'Party',
      'Compartir con tus grupos tu alias, tu foto de perfil si subiste una, tu XP de la semana, tu aporte a los retos y tus duelos.',
    ],
    ai_analysis: [
      'Análisis con IA',
      'Usar tus errores para hipótesis del tutor, con IDs seudónimos.',
    ],
    anonymized_improvement: [
      'Mejora con tus datos sin nombre',
      isPregradoBuild()
        ? 'Usamos tus respuestas y repasos con un identificador seudónimo, sin tu nombre ni tu correo, para saber qué preguntas cuestan más y mejorar los cuestionarios y el repaso. También sirve para mandar los reportes de fallas de la app. Lo puedes retirar cuando quieras.'
        : 'Usamos tus respuestas y repasos con un identificador seudónimo, sin tu nombre ni tu correo, para calcular cada noche la dificultad real de las preguntas, avisar a los médicos de opciones que casi nadie elige y comparar a los alumnos por percentiles. También sirve para mandar los reportes de fallas de la app y para guardar tu puntaje oficial si lo capturas. Lo puedes retirar cuando quieras.',
    ],
    // B15, 1.2. El responsable no se nombra aquí. Su nombre legal sale solo en el aviso de privacidad. En pregrado el
    // ejemplo habla de lo que aquí existe, la clase y el cuestionario, y no del examen del ENARM. Lo que se mide y
    // quién lo hace es lo mismo, así que el aviso de privacidad y su versión no cambian por esto
    product_analytics: [
      'Medición de uso',
      isPregradoBuild()
        ? 'Contamos qué partes de Studiare usas, por ejemplo si terminaste una clase o un cuestionario, con un identificador seudónimo y sin tu nombre, tu correo ni lo que escribes. Lo hace PostHog por encargo nuestro. Puedes apagarlo cuando quieras.'
        : 'Contamos qué partes de Studiare usas, por ejemplo si terminaste un repaso o un examen, con un identificador seudónimo y sin tu nombre, tu correo ni lo que escribes. Lo hace PostHog por encargo nuestro. Puedes apagarlo cuando quieras.',
    ],
  },
  /** La ayuda en una línea de Completa tu registro. La completa se lee en Configuración, Privacidad */
  short: {
    party: 'Tus grupos ven tu alias, tu foto, tu XP y tus duelos.',
    ai_analysis: 'El tutor usa tus errores, con IDs seudónimos.',
    anonymized_improvement: isPregradoBuild()
      ? 'Tus respuestas, sin nombre ni correo, para mejorar el contenido y reportar fallas.'
      : 'Tus respuestas, sin nombre ni correo, para calibrar preguntas, compararte y reportar fallas.',
    product_analytics: 'Qué partes usas, sin tu nombre. Lo hace PostHog por encargo nuestro.',
  },
  /** Se suma a la pista de la mejora en Configuración, Privacidad */
  withdrawal: isPregradoBuild()
    ? 'Si lo retiras, desde la noche siguiente tus datos dejan de usarse.'
    : 'Si lo retiras, desde la noche siguiente tus datos dejan de usarse y tu puntaje oficial se borra.',
} as const satisfies {
  purposes: Record<ConsentPurpose, readonly [string, string]>;
  short: Record<ConsentPurpose, string>;
  withdrawal: string;
};

/** La pista de un permiso en Configuración, Privacidad. La mejora suma qué pasa al retirarla */
export function privacyHint(purpose: ConsentPurpose): string {
  const [, hint] = consentTexts.purposes[purpose];
  return purpose === 'anonymized_improvement' ? `${hint} ${consentTexts.withdrawal}` : hint;
}
