// Textos de la franja del aviso general. Fuera de t para que no entren al JavaScript inicial, igual que moved.ts. Solo
// los importa la franja, que carga con lazy desde SiteNoticeLauncher. El texto del aviso lo escribe el admin. Español de
// México con trato de tú, sin signos de exclamación y sin dos puntos en la prosa

export const siteNoticeTexts = {
  /** El título de la franja según el tono, para que el tono no dependa solo del color */
  title: {
    notice: 'Aviso de Studiare',
    urgent: 'Aviso importante de Studiare',
  },
  dismiss: 'Cerrar',
  dismissLabel: 'Cerrar el aviso',
} as const;
