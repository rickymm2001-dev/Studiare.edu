// Los tres pasos de recuperar o crear la contraseña (StepDots). Va aparte de lanes/access.ts porque ese archivo lo baja el
// marco al arrancar, y estos textos solo hacen falta en esas pantallas. Español de México con trato de tú
export const accessStepsText = {
  label: 'Tus pasos',
  names: { email: 'Tu correo', code: 'Tu código', password: 'Tu contraseña' },
  done: 'listo',
} as const;
