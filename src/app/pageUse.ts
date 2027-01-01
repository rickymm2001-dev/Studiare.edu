// Si la persona ya empezó a usar la página desde que la abrió, y qué dejó a medio escribir. Lo lee la actualización sola
// (autoUpdate.ts) para no recargar encima de nadie. Va en el JavaScript inicial porque tiene que oír desde el principio,
// así que solo anota. Recorrer la página también cuenta como usarla. screenInUse.ts responde otra pregunta, si ya se usó
// un control de la pantalla abierta. No toca React.

const USE_EVENTS = ['pointerdown', 'keydown', 'wheel', 'input'] as const;

/**
 * Lo que trae la dirección de quien viene a media entrada, desde el correo o desde Google. Ese código sirve una sola vez,
 * así que recargar en ese momento dejaría a la persona sin entrar
 */
const ARRIVES_WITH_CODE = /[?&#](?:code|token|access_token|refresh_token|token_hash)=/;

let touched = false;
const edited = new Set<Element>();

function note(event: Event): void {
  // Una tecla que se quedó apretada desde la página anterior, como la F5 con la que recargó, no es usar esta
  if (event.type === 'keydown' && (event as KeyboardEvent).repeat) return;
  touched = true;
  if (event.type !== 'input' || !(event.target instanceof Element)) return;
  // Lo que ya salió de la pantalla se suelta, para no guardar elementos que nadie usa
  for (const element of edited) if (!element.isConnected) edited.delete(element);
  edited.add(event.target);
}

/** Empieza a oír. Se llama una vez, al arrancar */
export function watchPageUse(address = `${window.location.search}${window.location.hash}`): void {
  touched = ARRIVES_WITH_CODE.test(address);
  for (const type of USE_EVENTS) {
    window.addEventListener(type, note, { capture: true, passive: true });
  }
}

/** true si la persona ya tocó, recorrió o escribió algo desde que abrió la página */
export function pageTouched(): boolean {
  return touched;
}

/** Volver después de un buen rato cuenta como abrir de nuevo. Lo que quedó escrito se sigue respetando */
export function countAsReopened(): void {
  touched = false;
}

/** true si queda en la pantalla algún campo con texto que la persona escribió. Un buscador no cuenta */
export function hasUnfinishedText(): boolean {
  return [...edited].some((element) => {
    if (!element.isConnected || element.matches('[type="search"]')) return false;
    return ('value' in element ? element.value : element.textContent) !== '';
  });
}

/** Solo para las pruebas. Deja la página como recién abierta */
export function resetPageUseForTests(): void {
  touched = false;
  edited.clear();
  for (const type of USE_EVENTS) window.removeEventListener(type, note, { capture: true });
}
