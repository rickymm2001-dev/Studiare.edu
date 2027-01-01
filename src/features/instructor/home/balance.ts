// En computadora Resumen tiene una columna ancha (la gráfica y debajo dos angostas) y una a un lado con Por atender. Las
// reseñas y los exámenes van donde las dos columnas terminen más parejas, según lo que mide cada tarjeta

/** Dónde va una tarjeta. A un lado, bajo Por atender, o en la columna ancha bajo Mis cursos o bajo Donde peor les va */
export type Spot = 'side' | 'courses' | 'quizzes';

export interface Heights {
  attend: number;
  /** 0 sin gráfica */
  chart: number;
  courses: number;
  quizzes: number;
  /** 0 sin reseñas */
  reviews: number;
  /** 0 sin exámenes */
  dates: number;
}

export interface Placement {
  reviews: Spot;
  dates: Spot;
}

/** El espacio entre tarjetas, gap-5 */
const GAP = 20;

const SPOTS: readonly Spot[] = ['side', 'courses', 'quizzes'];

const stack = (...heights: number[]): number =>
  heights.filter((height) => height > 0).reduce((sum, height) => sum + height + GAP, -GAP);

/** Cuánto sobresale una columna de la otra */
export function gapOf(h: Heights, at: Placement): number {
  const under = (spot: Spot) => [
    at.reviews === spot ? h.reviews : 0,
    at.dates === spot ? h.dates : 0,
  ];
  const side = stack(h.attend, ...under('side'));
  const narrow = Math.max(
    stack(h.courses, ...under('courses')),
    stack(h.quizzes, ...under('quizzes')),
  );
  return Math.abs(side - stack(h.chart, narrow));
}

/** Lo mínimo que tienen que emparejarse las columnas para mover una tarjeta que ya se está viendo */
const WORTH_IT = 48;

/**
 * El acomodo que sigue al de ahora. El alto de una tarjeta cambia un poco de una columna a otra, así que por unos pixeles
 * no se mueve nada. Si no, una tarjeta podría pasar de un lado a otro sin parar
 */
export function settle(h: Heights, now: Placement): Placement {
  const next = balance(h);
  return gapOf(h, now) - gapOf(h, next) < WORTH_IT ? now : next;
}

/** El acomodo más parejo. Si empatan gana el que deja más tarjetas a un lado, que es el primero que se prueba */
export function balance(h: Heights): Placement {
  let best: Placement = { reviews: 'side', dates: 'side' };
  for (const reviews of SPOTS)
    for (const dates of SPOTS)
      if (gapOf(h, { reviews, dates }) < gapOf(h, best)) best = { reviews, dates };
  return best;
}
