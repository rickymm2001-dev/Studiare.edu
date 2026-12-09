// Entrada con contraseña en curso (A1). Entre que la contraseña abre la sesión y que el servidor dice si este
// equipo es nuevo, el puente de la nube no une la cuenta ni reclama el dispositivo. Sin esta marca las dos cosas
// corrían a la vez. El puente unía la cuenta mientras la pantalla ya cerraba la sesión para pedir el código, la
// app se tapaba un momento y, al destaparse, la pantalla de entrar volvía a la contraseña y el paso del código
// se perdía. La pantalla quita la marca al terminar y, si el equipo entra, pide revisar de nuevo. Vive solo en
// memoria de esta pestaña.
let active = false;

export function beginSignInCheck(): void {
  active = true;
}

export function endSignInCheck(): void {
  active = false;
}

export function isSignInCheckActive(): boolean {
  return active;
}
