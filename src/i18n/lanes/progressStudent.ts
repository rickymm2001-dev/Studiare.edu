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
  load: {
    value: (n: number) => (n === 1 ? '1 tarjeta' : `${n.toLocaleString('es-MX')} tarjetas`),
    empty: 'No hay repasos programados en estos días.',
  },
  activity: {
    title: 'Tu actividad de los últimos seis meses',
    loading: 'Cargando tu actividad',
  },
} as const;
