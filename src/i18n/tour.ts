// Textos del recorrido guiado de ocho pasos, sus botones y la línea Ver el recorrido de Configuración
// (B15, 4.2 a 4.6 del plan de B15). Fuera de t para que no entren al JavaScript inicial, que está al límite
// de los 300 KB (14.4). Solo los importan el recorrido, que carga con lazy cuando empieza, y la línea del
// Perfil, como lo hacen consents.ts y studentSync.ts, y no se integran en t. Un paso por cada clave de
// TOUR_STEPS (src/features/tour/steps.ts). Español de México con trato de tú, sin signos de exclamación y
// sin dos puntos en la prosa. Ningún texto promete resultados médicos ni de puntaje
import { AUDIENCE } from '@/config/audience';
import type { PregradoTourStep, TourAudience, TourStep, TourStepKey } from '@/features/tour/steps';

export const tourTexts = {
  steps: {
    welcome: {
      title: 'Te enseñamos Studiare en un minuto',
      text: 'Son siete paradas cortas. Puedes saltar la introducción cuando quieras y volver a verla en Configuración.',
    },
    home: {
      title: 'Inicio',
      text: 'Aquí ves lo de hoy, tus repasos, tus misiones y lo que te conviene reforzar.',
    },
    review: {
      title: 'Repasar',
      text: 'Tus tarjetas con repetición espaciada. En Ajustes del repaso eliges tus metas, el Pomodoro y los recordatorios.',
    },
    outlines: {
      title: 'Apuntes',
      text: 'Escribe en esquema y convierte líneas en tarjetas. En el teléfono está en Más. En Gratis lo ves con candado.',
    },
    simulator: {
      title: 'Simular',
      text: 'Preguntas tipo ENARM por rama o el examen completo de 280, con su parte en inglés.',
    },
    progress: {
      title: 'Progreso',
      text: 'Tu avance por rama, tus sesgos y por qué fallas, con lo que ya pasó.',
    },
    party: {
      title: 'Party',
      text: 'Grupos con tus amigos, retos y duelos. Invita y gana un mes. En Gratis lo ves con candado.',
    },
    settings: {
      title: 'Configuración',
      text: 'Tu perfil y tu plan, la apariencia y tu privacidad. Aquí vuelves a ver este recorrido.',
    },
  } satisfies Record<TourStep, { title: string; text: string }>,
  /** El recorrido de pregrado, sobre su menú (Inicio, Tienda, Mis cursos, Estudio y el menú de cuenta) */
  pregradoSteps: {
    welcome: {
      title: 'Empecemos por el menú',
      text: 'Aquí está cada parte de Studiare. Puedes saltar este capítulo y seguir con el que quieras.',
    },
    home: {
      title: 'Inicio',
      text: 'Aquí sigues con tu última clase, ves el repaso de hoy y lo que viene en tus cursos.',
    },
    courses: {
      title: 'Tienda',
      text: 'Todos los cursos, con sus unidades y clases. Revisa cada curso y prueba las clases de muestra antes de elegir.',
    },
    myCourses: {
      title: 'Mis cursos',
      text: 'Tus cursos con su avance. Abre cualquier clase y retoma el video donde lo dejaste.',
    },
    study: {
      title: 'Estudio',
      text: 'Tus tarjetas de repaso, tus mazos, la búsqueda y tus apuntes, todo en un mismo lugar.',
    },
    account: {
      title: 'Tu cuenta',
      text: 'En este menú están invitar amigos y la configuración. Aquí vuelves a ver este recorrido.',
    },
  } satisfies Record<PregradoTourStep, { title: string; text: string }>,
  /** El recorrido de pregrado por capítulos. La lista, los pasos de cada uno, el cierre y las prácticas */
  chapters: {
    title: 'Recorrido por Studiare',
    resumeTitle: 'Sigue donde te quedaste',
    intro: 'Son capítulos cortos y en algunos practicas sin guardar nada. Sal cuando quieras.',
    listLabel: 'Capítulos',
    start: 'Empezar',
    resume: (step: number) => `Seguir en el paso ${String(step)}`,
    skipAll: 'Saltar el recorrido',
    close: 'Cerrar',
    leave: 'Salir del recorrido',
    skipChapter: 'Saltar capítulo',
    seen: 'Visto',
    stepsCount: (total: number) => `${String(total)} pasos`,
    at: (step: number) => `Vas en el paso ${String(step)}`,
    progress: (chapter: string, number: number, total: number) =>
      `${chapter}, paso ${String(number)} de ${String(total)}`,
    learned: 'Lo que ya sabes hacer',
    nextChapter: (chapter: string) => `Seguir con ${chapter}`,
    showChapters: 'Ver los capítulos',
    names: {
      basics: {
        name: 'Conoce Studiare',
        hint: 'Dónde está cada cosa',
        done: 'Ya sabes dónde está todo',
        learned: ['Volver a tu última clase', 'Encontrar tus cursos', 'Llegar a tu cuenta'],
      },
      lesson: {
        name: 'La clase y tus apuntes',
        hint: 'Notas, tarjetas y dudas',
        done: 'Ya sabes tomar apuntes en clase',
        learned: [
          'Escribir sin salir de la clase',
          'Hacer una tarjeta desde una línea',
          'Guardar una duda con su minuto',
        ],
      },
      review: {
        name: 'Repasar',
        hint: 'Lo que hoy te toca',
        done: 'Ya sabes repasar',
        learned: [
          'Calificar según lo que recordaste',
          'Corregir o suspender una tarjeta',
          'Elegir qué repasar',
        ],
      },
    },
    steps: {
      lesson: {
        note: {
          title: 'Escribe sin salir de la clase',
          text: 'En cada clase tienes la pestaña Apuntes junto al video. Lo que escribes se guarda solo.',
        },
        card: {
          title: 'Convierte una línea en tarjeta',
          text: 'Usa Crear tarjeta o escribe >> entre la pregunta y la respuesta. La encuentras en la pestaña Tarjetas y en Repasar.',
        },
        doubt: {
          title: 'Guarda tu duda con su minuto',
          text: 'Guardar duda deja en Mis dudas la línea donde escribes, con el minuto si el video lo da. Si tu curso tiene seguimiento, las mandas por WhatsApp a tu instructor.',
        },
        seen: {
          title: 'Lleva la cuenta',
          text: 'Marca la clase como vista cuando la termines y tu temario lo recuerda.',
        },
        folders: {
          title: 'Tus apuntes, por materia',
          text: 'Cada materia arma su carpeta. Dentro de un apunte, Practicar te deja repasar sus tarjetas, y la Guía de apuntes explica cada herramienta.',
        },
      },
      review: {
        today: {
          title: 'Aquí está lo de hoy',
          text: 'Repasar junta las tarjetas que te tocan y calcula cuánto vas a tardar.',
        },
        answer: {
          title: 'Prueba con una tarjeta',
          text: 'Contesta de memoria, voltéala y califica según lo que recordaste. Lo que te cuesta regresa pronto.',
        },
        fix: {
          title: 'Si algo no cuadra, se arregla',
          text: 'Durante el repaso puedes editar la tarjeta con la tecla E o suspenderla con la tecla S. Al suspenderla aparece Deshacer.',
          // En el teléfono no hay teclado. Editar es un lápiz sin texto y Suspender va en el menú de la tarjeta
          phoneText:
            'Durante el repaso toca el lápiz para editar la tarjeta. Suspender está en los tres puntos y después aparece Deshacer.',
        },
        choose: {
          title: 'Repasa solo lo que necesitas',
          text: 'Elige lo del día, solo lo vencido, solo las nuevas o un mazo completo aunque no toque.',
        },
        search: {
          title: 'Encuentra cualquier tarjeta',
          text: 'En las pestañas de Estudio están tus mazos, la búsqueda de tarjetas y tus apuntes.',
        },
      },
    },
    practice: {
      label: 'Práctica, no se guarda',
      noteField: 'Escribe una nota',
      notePlaceholder: 'Escribe algo y presiona Enter',
      noteExample: 'Repasar esto antes del parcial',
      noteSaved: 'Nota guardada',
      cardLine: 'Unidad funcional del riñón >> Nefrona',
      makeCard: 'Crear tarjeta',
      cardMade: 'Tarjeta creada. Pregunta Unidad funcional del riñón, respuesta Nefrona',
      doubtLine: 'No me quedó claro el segundo paso',
      saveDoubt: 'Guardar duda',
      doubtSaved: 'Duda guardada con el minuto 12 del ejemplo',
      lessonName: 'Clase de ejemplo',
      markSeen: 'Marcar como vista',
      unmarkSeen: 'Desmarcar como vista',
      marked: 'Marcada como vista',
      question: '¿Cuál es la unidad funcional del riñón?',
      answer: 'Nefrona',
      reveal: 'Mostrar respuesta',
      rated: (rating: string) =>
        `Calificaste ${rating}. Lo que te cuesta vuelve antes y lo que ya sabes tarda más.`,
      answerField: 'Respuesta de la tarjeta',
      edit: 'Editar',
      doneEditing: 'Listo',
      suspend: 'Suspender',
      undo: 'Deshacer',
      suspended: 'Tarjeta suspendida. Ya no sale al repasar.',
      restored: 'La tarjeta vuelve a salir al repasar.',
    },
  },
  /** El contador que va al principio del título, así el lector de pantalla lo dice (4.4) */
  counter: (number: number, total: number) => `Paso ${String(number)} de ${String(total)}`,
  skip: 'Saltar introducción',
  back: 'Atrás',
  next: 'Siguiente',
  finish: 'Terminar',
  /** La línea de Perfil, junto a Tu sesión (4.6) */
  settings: {
    title: 'Recorrido por Studiare',
    description:
      AUDIENCE === 'pregrado'
        ? 'Vuelve a ver los capítulos y practica sin guardar nada.'
        : 'Vuelve a ver las paradas principales de la app, en un minuto.',
    button: 'Ver el recorrido',
  },
} as const;

/** El título y el texto de un paso del recorrido de esa audiencia */
export function stepTextOf(
  audience: TourAudience,
  step: TourStepKey,
): { title: string; text: string } {
  const fallback = tourTexts.steps.welcome;
  if (audience === 'pregrado') {
    return step in tourTexts.pregradoSteps
      ? tourTexts.pregradoSteps[step as PregradoTourStep]
      : fallback;
  }
  return step in tourTexts.steps ? tourTexts.steps[step as TourStep] : fallback;
}
