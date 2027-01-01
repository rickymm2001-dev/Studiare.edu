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
        learned: [
          'Volver a tu última clase',
          'Encontrar tus cursos',
          'Buscar desde cualquier pantalla',
        ],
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
      tools: {
        name: 'Tus herramientas de apuntes',
        hint: 'Ordena, haz tarjetas y practica',
        done: 'Ya dominas tus apuntes',
        learned: [
          'Ordenar tus notas con sangría',
          'Hacer tarjetas mientras escribes',
          'Practicar las de una clase',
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
      calendar: {
        name: 'Calendario',
        hint: 'Tus fechas y tus repasos',
        done: 'Ya manejas tu calendario',
        learned: [
          'Leer lo que viene en tu mes',
          'Cambiar la forma de verlo',
          'Llevar tus repasos a tu calendario',
        ],
      },
      account: {
        name: 'Tu cuenta',
        hint: 'Progreso, ajustes y ayuda',
        done: 'Ya conoces Studiare',
        learned: ['Ver cómo vas', 'Encontrar tus ajustes', 'Repetir este recorrido cuando quieras'],
      },
    },
    steps: {
      basics: {
        menu: {
          title: 'Empecemos por el menú',
          text: 'Desde aquí llegas a cada parte de Studiare. Sigue para ver las principales.',
        },
        home: {
          title: 'Inicio',
          text: 'Aquí sigues tu última clase y ves lo que te toca repasar hoy.',
        },
        catalog: {
          title: 'Prueba antes de elegir',
          text: 'Cada materia enseña sus unidades y sus clases antes de que decidas, y algunas clases se pueden probar.',
        },
        myCourses: {
          title: 'Sigue donde te quedaste',
          text: 'Tus cursos guardan tu avance. Desde aquí abres cualquier clase.',
        },
        study: {
          title: 'Todo tu estudio está junto',
          text: 'En Estudio tienes Repasar con tus tarjetas y tus mazos, la búsqueda y tus apuntes.',
        },
        search: {
          title: 'Busca sin recorrer',
          text: 'Presiona la tecla / y escribe a dónde quieres ir o qué tarjeta buscas.',
          phoneText: 'Toca la lupa y escribe a dónde quieres ir o qué tarjeta buscas.',
        },
      },
      lesson: {
        note: {
          title: 'Escribe sin salir de la clase',
          text: 'En cada clase tienes la pestaña Apuntes junto al video. Cada Enter guarda tu nota con el minuto del video.',
        },
        card: {
          title: 'Convierte una línea en tarjeta',
          text: 'Toca Tarjeta o escribe >> entre la pregunta y la respuesta. La encuentras en la pestaña Tarjetas y en Repasar.',
        },
        doubt: {
          title: 'Guarda tu duda con su minuto',
          text: 'Duda deja en Mis dudas la línea que escribes, con el minuto si el video lo da. Si tu curso tiene seguimiento, las mandas por WhatsApp a tu instructor.',
        },
        seen: {
          title: 'Lleva la cuenta',
          text: 'Marca la clase como vista cuando la termines y tu temario lo recuerda.',
        },
        folders: {
          title: 'Tus apuntes, por materia',
          text: 'Cada materia arma su carpeta. Dentro de un apunte, Practicar te deja repasar sus tarjetas.',
        },
      },
      tools: {
        indent: {
          title: 'Ordena con sangría',
          text: 'En la vista Esquema, Tab mete la línea un nivel y Shift Tab la saca. En Por minuto están en Más herramientas.',
          phoneText:
            'Los botones de sangría meten la línea en la de arriba o la sacan. En Por minuto están en Más herramientas.',
        },
        marks: {
          title: 'Las marcas hacen tarjetas',
          text: 'Con una marca al escribir, la línea se vuelve tarjeta. Prueba las tres.',
        },
        minute: {
          title: 'Cada nota, con su minuto',
          text: 'En Por minuto, cada nota guarda el minuto del video y al tocarlo regresas ahí. Con el campo vacío, Minuto deja una marca para volver.',
        },
        shortcuts: {
          title: 'Atajos sin soltar el teclado',
          text: 'Funcionan en la clase mientras escribes tus apuntes.',
          phoneText: 'Toca Minuto para marcar por dónde vas sin dejar de escribir.',
        },
        practicar: {
          title: 'Practica lo de la clase',
          text: 'Cuando la clase ya tiene tarjetas, Practicar las abre en el mismo panel, sin salir de la clase.',
        },
        guide: {
          title: 'La guía completa vive aquí',
          text: 'Elige un tema y te enseña cómo se usa, con un ejemplo y una práctica.',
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
      calendar: {
        month: {
          title: 'Tu mes de estudio',
          text: 'Aquí ves, día por día, lo que viene y lo que ya hiciste.',
        },
        add: {
          title: 'Elige un día y agrega',
          text: 'Toca un día, usa Agregar fecha y la fecha ya viene puesta. Di si es examen, pendiente u otra cosa.',
        },
        addBasic: {
          title: 'Anota tus exámenes',
          text: 'Debajo del calendario, en Tus fechas importantes, agregas tus parciales, ordinarios y extraordinarios. Al guardar eliges quién los ve.',
        },
        color: {
          title: 'Dale su color',
          text: 'Cada fecha lleva el color que elijas. Si no eliges, usa el de su materia.',
        },
        instructor: {
          title: 'Decide si tu instructor la ve',
          text: 'Es un sí o un no y solo sale en los exámenes. Lo demás nada más lo ves tú.',
        },
        viewsWeek: {
          title: 'Míralo como te acomode',
          text: 'Mes, Semana o Agenda. En la agenda marcas como hechos tus pendientes.',
        },
        views: {
          title: 'Míralo como te acomode',
          text: 'Mes o Agenda. La agenda junta cuatro semanas en una sola lista.',
        },
        export: {
          title: 'Lleva tus repasos',
          text: 'En Más opciones descargas tus días de repaso para el calendario que ya usas.',
        },
      },
      account: {
        progress: {
          title: 'Mira cómo vas',
          text: 'Progreso cuenta tus días seguidos de estudio y te adelanta cuántos repasos vienen.',
        },
        account: {
          title: 'Tu cuenta está aquí',
          text: 'En este menú están Configuración, Ayuda y los textos legales.',
          phoneText: 'En Cuenta encuentras Progreso, Calendario, Configuración y Ayuda.',
        },
        settings: {
          title: 'Tus ajustes',
          text: 'Perfil, Apariencia y Privacidad van cada uno en su pestaña.',
        },
        inviteRewards: {
          title: 'Invita y gana créditos',
          text: 'Cuando alguien llega por tu invitación puedes ganar créditos para más cursos. En el menú de tu cuenta, Invitar tiene tu enlace y las reglas.',
        },
        invite: {
          title: 'Invita a tus compañeros',
          text: 'En el menú de tu cuenta, Invitar tiene tu enlace para compartir.',
        },
        again: {
          title: 'Vuelve cuando quieras',
          text: 'El recorrido vive en Ayuda y en Configuración, capítulo por capítulo.',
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
      makeCard: 'Tarjeta',
      cardMade: 'Tarjeta creada. Pregunta Unidad funcional del riñón, respuesta Nefrona',
      doubtLine: 'No me quedó claro el segundo paso',
      saveDoubt: 'Duda',
      doubtSaved: 'Duda guardada con el minuto 12 del ejemplo',
      lessonName: 'Clase de ejemplo',
      markSeen: 'Marcar como vista',
      unmarkSeen: 'Desmarcar como vista',
      marked: 'Vista',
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
      parentLine: 'Partes de la nefrona',
      childLine: 'Glomérulo',
      indented: 'La segunda línea quedó dentro de la primera.',
      outdented: 'La segunda línea quedó al mismo nivel que la primera.',
      marksLabel: 'Marca',
      cardsLabel: 'Tarjetas que salen',
      cardsOut: (count: number) =>
        count === 1 ? 'Sale una tarjeta.' : `Salen ${String(count)} tarjetas.`,
      minuteSaved: 'Quedó el minuto 12 del ejemplo.',
      exampleMinute: 'min 12',
      examExample: 'Parcial de ejemplo',
      daysLabel: 'Días de ejemplo',
      day: (day: number) => `Día ${String(day)} de ejemplo`,
      dateField: 'Título de la fecha',
      dateSaved: (day: number) => `Quedó en el día ${String(day)} del ejemplo.`,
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
