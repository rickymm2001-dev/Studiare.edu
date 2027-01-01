// Textos de Configuración en pestañas, solo en pregrado. Aparte de settingsPage.ts para que bajen con la pantalla y no con
// el JavaScript inicial. Español de México con trato de tú
export const settingsTabsText = {
  /** El nombre del grupo de pestañas para el lector de pantalla */
  tabsLabel: 'Apartados de Configuración',
  tabs: { perfil: 'Perfil', apariencia: 'Apariencia', privacidad: 'Privacidad y datos' },
  profile: {
    optional: 'Todo es opcional, menos tu alias.',
    visibility:
      'Los ves tú y el equipo de Studiare. El instructor de una materia ve tu nombre completo solo en las fechas de tu Calendario que hagas visibles, y solo si lo aceptas.',
    closeEdit: 'Cerrar editar perfil',
  },
  invoices: {
    closeForm: 'Cerrar pedir factura',
    /** Al cerrar el formulario con datos fiscales ya escritos */
    unsaved: {
      title: 'Tu solicitud no se ha enviado',
      body: 'Si cierras ahora, se pierden los datos fiscales que escribiste.',
      stay: 'Seguir con la solicitud',
      leave: 'Cerrar sin enviar',
    },
  },
  appearance: {
    /** El texto de muestra del tamaño de letra */
    sample: 'Así se verá tu texto. La glucólisis ocurre en el citosol y rinde 2 ATP netos.',
    movement: 'Movimiento y lectura',
    advanced: 'Avanzado',
    undo: 'Deshacer',
    changed: {
      theme: {
        system: 'Listo, el tema sigue a tu sistema.',
        light: 'Listo, tema claro.',
        dark: 'Listo, tema oscuro.',
      },
      size: (name: string) => `Listo, texto ${name.toLowerCase()}.`,
      font: (name: string) => `Listo, fuente ${name.toLowerCase()}.`,
      animations: (on: boolean) => `Animaciones ${on ? 'encendidas' : 'apagadas'}.`,
      confetti: (on: boolean) => `Confeti ${on ? 'encendido' : 'apagado'}.`,
      sounds: (on: boolean) => `Sonidos ${on ? 'encendidos' : 'apagados'}.`,
    },
  },
  privacy: {
    erase: 'Borrar datos o cuenta',
    closeErase: 'Cerrar borrar datos o cuenta',
    /** Dentro del cajón el botón de descargar ya no está arriba, así que se dice dónde está */
    exportFirst:
      'Antes de eliminar, cierra este panel y usa Descargar mis datos. Después de eliminar no se pueden recuperar.',
  },
} as const;
