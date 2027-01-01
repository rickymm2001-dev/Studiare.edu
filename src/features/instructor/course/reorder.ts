// Las cuentas de arrastrar un renglón de una lista. Sin DOM, para poder probarlas

/** Dónde empieza y cuánto mide un renglón, en la misma escala que lo arrastrado */
export interface Slot {
  top: number;
  height: number;
}

/**
 * En qué lugar quedaría el renglón from si se suelta después de moverlo by pixeles. Le gana el lugar a un vecino cuando su
 * orilla pasa de la mitad de él
 */
export function dropIndex(slots: readonly Slot[], from: number, by: number): number {
  const mine = slots[from];
  if (!mine) return from;
  const top = mine.top + by;
  const bottom = top + mine.height;
  let to = from;
  slots.forEach((slot, index) => {
    const middle = slot.top + slot.height / 2;
    if (index < from && top < middle) to = Math.min(to, index);
    if (index > from && bottom > middle) to = Math.max(to, index);
  });
  return to;
}

/** Cuánto se hace a un lado el renglón index mientras from va a quedar en to */
export function shiftOf(slots: readonly Slot[], from: number, to: number, index: number): number {
  const mine = slots[from];
  if (!mine || index === from) return 0;
  const [first, second] = slots;
  const gap = first && second ? second.top - first.top - first.height : 0;
  const step = mine.height + gap;
  if (index > from && index <= to) return -step;
  if (index < from && index >= to) return step;
  return 0;
}
