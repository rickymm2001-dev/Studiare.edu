// Las direcciones del simulador de parcial. Viven aparte de los textos (exam.ts) porque las rutas van en el JavaScript
// inicial y los textos no
export const examPaths = {
  index: '/simulador',
  block: '/simulador/:blockId',
} as const;
