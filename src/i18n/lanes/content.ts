// Textos del carril Contenido. Video, tienda, Mis cursos y cuestionarios (bloques C). F0 lo deja vacío y registrado en es-MX.ts bajo t.lanes.content, para que
// los bloques de este carril agreguen sus textos aquí y no toquen es-MX.ts. Español de México con trato de tú
export const contentLaneText = {
  paths: {
    // Solo en desarrollo y pruebas. Muestra el reproductor con datos de demostración
    videoDemo: '/video-demostracion',
  },
  // C1. El reproductor de las clases en video
  video: {
    regionLabel: 'Reproductor de la clase',
    loading: 'Preparando tu clase',
    retry: 'Volver a cargar',
    states: {
      no_access: {
        title: 'Esta clase no está incluida en tu acceso',
        description: 'Cuando la tengas activa, el video aparece aquí.',
      },
      device: {
        title: 'Tu cuenta está activa en otro dispositivo',
        description:
          'Cambia la cuenta a este dispositivo desde Configuración para ver la clase aquí.',
      },
      no_video: {
        title: 'Esta clase todavía no tiene video',
        description: 'Cuando se suba, lo verás aquí.',
      },
      unauthorized: {
        title: 'Tu sesión terminó',
        description: 'Entra de nuevo para ver la clase.',
      },
      not_configured: {
        title: 'El video todavía no está disponible',
        description: 'Estamos terminando de prepararlo. Intenta de nuevo más tarde.',
      },
      failed: {
        title: 'No pudimos cargar la clase',
        description: 'Revisa tu conexión e intenta de nuevo.',
      },
    },
    tampered: {
      title: 'La clase se detuvo',
      description:
        'Detectamos que la marca de agua con tu correo cambió o se quitó. Vuelve a cargar la clase para seguir viéndola.',
    },
    fullscreen: {
      enter: 'Pantalla completa',
      exit: 'Salir de pantalla completa',
    },
    frameTitle: 'Video de la clase',
    parts: {
      label: 'Partes de la clase',
      part: (number: number) => `Parte ${number}`,
    },
    fallbackNotice: 'Estás viendo una versión temporal de este video.',
    staffNotice: 'Vista del equipo. Tu paso por aquí no cuenta como progreso.',
    demo: {
      title: 'Reproductor de video',
      label: 'Demostración',
      notice: 'Demostración. Esto no es el video de una clase real.',
      body: 'Aquí va el video. Mira cómo se mueve la marca de agua y cómo sigue visible en pantalla completa.',
      email: 'alumno.demostracion@ejemplo.mx',
    },
  },
} as const;
