// El botón de play de Studiare. Donde se reproduce o se abre una clase en video, en lugar del triángulo va el isotipo de la
// marca, que ya tiene forma de play (Ricardo, 16 de diciembre de 2026). Repaso, Pomodoro, simuladores y tarjetas
// conservan el triángulo, que ahí no es video. El trazo sale del logotipo
// de src/assets/brand, vectorizado para que se vea nítido a cualquier tamaño.
// La pieza grande toma el color del texto (currentColor) y la pequeña va siempre en cielo. Así, sobre un botón
// marino con texto blanco queda igual que el logotipo para fondo oscuro, y sobre texto marino igual que el
// logotipo normal. Con tone brand la pieza grande va en el color de los títulos, marino en claro y claro en oscuro
import type { SVGProps } from 'react';
import { cn } from '@/ui/cn';

/** El cielo del isotipo, el mismo en claro y en oscuro */
export const PLAY_MARK_ACCENT = '#19A3F1';

const BODY =
  'M7.50 63.95C7.50 63.73 7.00 63.35 6.13 62.92C3.69 61.70 2.27 60.31 1.07 57.95C0.68 57.18 0.35 56.73 0.12 56.65C-0.06 56.60 -0.07 7.41 0.11 7.35C0.36 7.27 0.70 6.81 1.09 6.03C2.29 3.68 3.65 2.33 6.06 1.12C6.92 0.69 7.40 0.36 7.47 0.12C7.51 0.00 7.60 0.00 10.41 0.00L13.31 0.00L13.41 0.19C13.56 0.48 13.89 0.69 15.59 1.53C17.51 2.48 19.33 3.45 19.61 3.67C19.88 3.87 20.06 4.17 20.06 4.39C20.06 4.81 19.86 4.99 18.45 5.84C15.03 7.89 12.54 11.35 11.94 14.88C11.41 18.04 11.60 21.68 12.41 23.72C13.51 26.51 15.22 28.54 18.03 30.40C20.71 32.17 22.93 33.10 26.84 34.09C32.12 35.43 33.48 35.87 35.30 36.81C38.05 38.24 39.70 40.36 40.31 43.26C40.77 45.45 40.21 47.83 38.83 49.52C37.85 50.72 37.07 51.22 31.88 53.94C31.17 54.31 29.78 55.04 28.78 55.56C27.78 56.09 26.15 56.95 25.16 57.47C24.16 57.99 22.85 58.68 22.25 59.00C18.23 61.12 17.28 61.62 15.70 62.41C13.75 63.40 13.63 63.47 13.44 63.78L13.30 64.00L10.40 64.00C8.81 64.00 7.50 63.98 7.50 63.95Z';
const ACCENT =
  'M49.04 44.50C48.61 44.37 48.48 44.07 48.25 42.72C47.97 41.06 47.78 40.37 47.24 38.94C44.90 32.81 40.01 29.22 31.03 27.03C26.30 25.87 24.75 25.33 23.08 24.21C20.43 22.45 19.26 19.96 19.63 16.91C19.95 14.35 21.61 12.58 24.66 11.57C26.40 10.99 28.41 10.81 31.11 11.00C33.61 11.18 34.43 11.41 36.56 12.52C38.03 13.28 41.08 14.88 42.31 15.53C42.91 15.85 44.19 16.53 45.16 17.03C46.12 17.54 47.37 18.20 47.94 18.50C48.50 18.80 49.78 19.48 50.78 20.00C57.28 23.42 57.47 23.53 58.72 24.78C60.61 26.66 61.59 28.96 61.67 31.67C61.76 34.65 60.77 37.17 58.72 39.22C57.52 40.42 57.25 40.59 52.38 43.15C49.78 44.52 49.50 44.64 49.04 44.50Z';

export interface PlayMarkProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  /** current toma el color del texto. brand usa el color de los títulos, para cuando va suelto sobre la superficie */
  tone?: 'current' | 'brand';
}

export function PlayMark({ tone = 'current', className, ...props }: PlayMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      // Con un margen alrededor, para que pese lo mismo que los íconos de trazo que lo rodean
      viewBox="-8 -8 80 80"
      width={24}
      height={24}
      aria-hidden
      focusable="false"
      data-play-mark=""
      className={cn('shrink-0', tone === 'brand' && 'text-heading', className)}
      {...props}
    >
      <path fill="currentColor" d={BODY} />
      <path fill={PLAY_MARK_ACCENT} d={ACCENT} />
    </svg>
  );
}
