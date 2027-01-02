// Cuánto se espera a que el marco del video diga algo antes de avisar que no cargó (FA-01). La página del reproductor
// de Bunny manda ready en cuanto carga, antes de pedir el video y sin que nadie le dé play, así que una clase en pausa
// o sin empezar ya habló. Si no llega nada, el marco no cargó, casi siempre por un bloqueador de anuncios o porque la
// red lo filtra. El marco es de otro origen y no deja ver su error, por eso se mide el silencio

/** Con la pestaña a la vista. De sobra para una red lenta, y corto para quien mira un cuadro negro */
export const PLAYER_SILENT_MS = 15_000;

/**
 * Llama a onSilent una vez si pasa el tiempo sin que nadie lo detenga. Con la pestaña oculta o con el marco fuera de la
 * vista no cuenta, porque el navegador lo frena y este no contesta hasta que se ve. Al volver, la cuenta empieza de
 * cero. Devuelve cómo detenerlo
 */
export function watchPlayerSilence(
  frame: Element,
  onSilent: () => void,
  waitMs = PLAYER_SILENT_MS,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inView = true;
  const observer =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((entries) => {
          const now = entries.at(-1)?.isIntersecting ?? true;
          if (now === inView) return;
          inView = now;
          count();
        });
  const stop = () => {
    clearTimeout(timer);
    observer?.disconnect();
    document.removeEventListener('visibilitychange', count);
  };
  const count = () => {
    clearTimeout(timer);
    if (!inView || document.visibilityState === 'hidden') return;
    timer = setTimeout(() => {
      stop();
      onSilent();
    }, waitMs);
  };
  document.addEventListener('visibilitychange', count);
  observer?.observe(frame);
  count();
  return stop;
}
