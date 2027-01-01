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

/** El acomodo más parejo. Si empatan gana el que deja más tarjetas a un lado, que es el primero que se prueba */
export function balance(h: Heights): Placement {
  let best: Placement = { reviews: 'side', dates: 'side' };
  for (const reviews of SPOTS)
    for (const dates of SPOTS)
      if (gapOf(h, { reviews, dates }) < gapOf(h, best)) best = { reviews, dates };
  return best;
}
