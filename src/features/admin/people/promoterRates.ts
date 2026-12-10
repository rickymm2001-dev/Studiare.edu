// Las tasas de un promotor, con las mismas reglas que admin_set_promoter. Directo de 0 a 30, segundo nivel de 0 a 20 y el
// segundo no mayor que el directo. Vacío es sin tasa y lo decide el servidor con la de la fila o la que trae
import { peopleLaneText } from '@/i18n/lanes/people';

const text = peopleLaneText.promoter;

export const DIRECT_MAX = 30;
export const SECOND_MAX = 20;

function readRate(value: string): number | null | 'bad' {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const number = Number(trimmed.replace(',', '.'));
  return Number.isFinite(number) ? number : 'bad';
}

export interface RateCheck {
  direct: number | null;
  second: number | null;
  directError: string | null;
  secondError: string | null;
}

/**
 * mode add. Las dos tasas o ninguna, porque con una sola el servidor completa la otra y puede rechazar. mode edit. Lo que
 * falte se toma de la tasa vigente del promotor, y el segundo nivel se compara contra el directo que quedaría
 */
export type RateMode = { kind: 'add' } | { kind: 'edit'; directPct: number; secondPct: number };

export function checkRates(
  direct: string,
  second: string,
  mode: RateMode = { kind: 'add' },
): RateCheck {
  const directRate = readRate(direct);
  const secondRate = readRate(second);
  let directError: string | null = null;
  let secondError: string | null = null;
  if (directRate === 'bad') directError = text.rateNumber;
  else if (directRate !== null && (directRate < 0 || directRate > DIRECT_MAX)) {
    directError = text.directRange;
  }
  if (secondRate === 'bad') secondError = text.rateNumber;
  else if (secondRate !== null && (secondRate < 0 || secondRate > SECOND_MAX)) {
    secondError = text.secondRange;
  }
  if (directError === null && secondError === null) {
    if (mode.kind === 'add') {
      if (directRate === null && secondRate !== null) directError = text.bothOrNone;
      else if (directRate !== null && secondRate === null) secondError = text.bothOrNone;
      else if (
        typeof directRate === 'number' &&
        typeof secondRate === 'number' &&
        secondRate > directRate
      ) {
        secondError = text.secondAboveDirect;
      }
    } else {
      const effectiveDirect = typeof directRate === 'number' ? directRate : mode.directPct;
      const effectiveSecond = typeof secondRate === 'number' ? secondRate : mode.secondPct;
      if (effectiveSecond > effectiveDirect) {
        if (typeof secondRate === 'number') secondError = text.secondAboveDirect;
        else directError = text.directBelowSecond(mode.secondPct);
      }
    }
  }
  return {
    direct: typeof directRate === 'number' ? directRate : null,
    second: typeof secondRate === 'number' ? secondRate : null,
    directError,
    secondError,
  };
}
