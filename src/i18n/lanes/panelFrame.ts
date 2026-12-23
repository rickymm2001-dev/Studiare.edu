// Textos del marco de los dos paneles, Administración y Panel del instructor. El menú de la izquierda, el cajón del
// teléfono y lo que dice cualquier tarjeta de Inicio
export const panelFrameText = {
  menu: 'Menú',
  closeMenu: 'Cerrar el menú',
  home: 'Inicio',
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
