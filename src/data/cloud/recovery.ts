// Recuperar la contraseña en curso (A1). La sesión que abre el código de recuperación existe solo para elegir
// la contraseña nueva. Si el puente de la nube la tratara como una entrada normal, reclamaría el dispositivo,
// un tercer equipo recibiría DV002 y la app lo sacaría antes de poder guardar la contraseña. Mientras esta marca
// esté puesta, el puente ni une la cuenta ni reclama. Al terminar se quita y se vuelve a revisar, y ahí sí
// aplican el tope de dos dispositivos y el resto de reglas. Vive solo en memoria de esta pestaña.
let active = false;

export function beginPasswordRecovery(): void {
  active = true;
}

export function endPasswordRecovery(): void {
  active = false;
}

export function isPasswordRecoveryActive(): boolean {
  return active;
}
