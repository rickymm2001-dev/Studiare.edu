// Textos de Cómo vas que solo salen en pregrado, de la maqueta de interiores aprobada en enero de 2027. Se importan
// directo desde src/features/progress. Español de México con trato de tú. Nada pronostica calificaciones
export const progressStudentText = {
  week: {
    /** Lo que oye el lector de pantalla en lugar de los puntos */
    label: (n: number) =>
      n === 0
        ? 'En los últimos 7 días todavía no cuenta ninguno'
        : n === 1
          ? 'En los últimos 7 días cuenta 1'
          : `En los últimos 7 días cuentan ${n}`,
    review: 'Repasar tarjetas',
  },
  courses: {
    title: 'Avance de lo comprado',
    seeAll: 'Ver todos tus cursos',
    ring: (title: string, percent: number) => `${title}, ${percent} % visto de lo comprado`,
    loading: 'Cargando tus cursos',
    failed: 'No pudimos cargar tus cursos.',
    retry: 'Volver a cargar',
    device:
      'Tu cuenta está activa en otro dispositivo. Para ver tu avance aquí, cámbiala a este dispositivo.',
    deviceCta: 'Ir a Dispositivos',
    empty: 'Cuando tengas un curso, aquí verás cuánto llevas visto.',
    emptyCta: 'Ver cursos',
  },
  /** Las dos pestañas del teléfono */
  tabs: { label: 'Qué quieres ver', days: 'Días seguidos', load: 'Próximas tarjetas' },
  totals: {
    cards: 'Tarjetas repasadas en total',
    minutes: 'Minutos de repaso y Pomodoro en total',
  },
  /** El renglón que abre la explicación de una tarjeta */
  how: 'Cómo se cuenta',
  load: {
    title: 'Tarjetas que te van a tocar',
    /** Qué es real y qué se supone, a la vista */
    projected: 'Hoy es lo que te falta. Lo demás es una proyección.',
    /** El promedio por día. Con menos de 10 lleva un decimal, para que 0.4 no se lea como 0 */
    average: (n: number) =>
      n > 0 && n < 1
        ? 'Menos de 1'
        : n.toLocaleString('es-MX', { maximumFractionDigits: n < 10 ? 1 : 0 }),
    chart: (days: number, average: string, peak: string) =>
      `Carga de los próximos ${days} días. Repasos por día en promedio, ${average.toLocaleLowerCase('es-MX')}. El día más cargado es ${peak}.`,
    peakWith: (n: number) =>
      `Día más cargado, con ${n === 1 ? '1 tarjeta' : `${n.toLocaleString('es-MX')} tarjetas`}`,
    value: (n: number) => (n === 1 ? '1 tarjeta' : `${n.toLocaleString('es-MX')} tarjetas`),
    empty: 'No hay repasos programados en estos días.',
  },
  activity: {
    title: 'Tu actividad de los últimos seis meses',
    phoneTitle: 'Tu actividad de los últimos tres meses',
    loading: 'Cargando tu actividad',
  },
} as const;
