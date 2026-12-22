// Textos de Cerrar sesión cuando en el dispositivo queda algo que no está en la cuenta (SEGURIDAD.md, B3). Bajan
// junto con su aviso, no van en el JavaScript inicial. Español de México con trato de tú
export const signOutText = {
  working: {
    title: 'Cerrando tu sesión',
    body: 'Estamos guardando tus últimos cambios en tu cuenta. Tarda unos segundos.',
  },
  pending: {
    title: 'Hay algo tuyo que solo está en este dispositivo',
    body: 'Puede ser un cambio sin sincronizar, un examen a medias o dudas que no has mandado. Si lo borras, se pierde. Si lo dejas, quien use este navegador podría verlo.',
    retry: 'Guardar y volver a intentar',
    keep: 'Salir y dejarlo aquí',
    erase: 'Salir y borrarlo',
    cancel: 'Seguir en mi cuenta',
  },
  failed: {
    title: 'No pudimos borrar tus datos de este dispositivo',
    body: 'Cierra las otras pestañas de Studiare y vuelve a intentar. También puedes salir y dejarlos aquí.',
    retry: 'Volver a intentar',
  },
};
