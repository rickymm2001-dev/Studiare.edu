// Textos del marco de los dos paneles, Administración y Panel del instructor. El menú de la izquierda, el cajón del
// teléfono y lo que dice cualquier tarjeta de Inicio
export const panelFrameText = {
  menu: 'Menú',
  closeMenu: 'Cerrar el menú',
  home: 'Inicio',
  /** Sale del panel a la app del alumno */
  backToApp: 'Volver a la app',
  /** El nombre de la fila de pestañas, para quien usa lector de pantalla */
  tabs: (section: string) => `Pestañas de ${section}`,
  /** En los accesos directos de Inicio, cómo va una pestaña de un apartado. La frase sigue, así que va en minúscula */
  tabStatus: (tab: string, status: string) =>
    `${tab}, ${status.charAt(0).toLocaleLowerCase('es-MX')}${status.slice(1)}`,
  /** En el buscador, para no confundir las Ventas de un panel con las del otro */
  searchEntry: (panel: string, place: string) => `${panel}, ${place}`,
  /** Va junto al nombre de un apartado, para quien usa lector de pantalla */
  pending: (n: number) => `${String(n)} por atender`,
  card: {
    loading: (title: string) => `Cargando ${title}`,
    failed: 'No pudimos leer estos datos.',
    retry: 'Reintentar',
    retryFor: (title: string) => `Reintentar ${title}`,
    missing: 'Llega con la próxima actualización del servidor.',
  },
} as const;
