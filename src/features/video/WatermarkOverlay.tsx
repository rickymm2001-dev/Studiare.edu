// La marca de agua del reproductor (C1, 4.1 del plan de pregrado). Una capa encima del video con el correo del
// alumno en tres o cuatro puntos que cambian de lugar cada pocos segundos. El código opaco que manda el servidor ya
// no se muestra y solo queda de respaldo si el correo llegara vacío. Es pequeña y de baja opacidad para no tapar el
// video, y no recibe clics. Vive dentro del contenedor del reproductor, el mismo que se agranda en pantalla
// completa, así la marca sigue visible
import { useEffect, useState } from 'react';
import { WATERMARK_SAFE, watermarkPoints, watermarkText } from '@/engines/watermark';

/** Cada cuántos milisegundos cambian de lugar los puntos */
export const WATERMARK_INTERVAL_MS = 6000;

export function WatermarkOverlay({
  email,
  code,
  points = 4,
  intervalMs = WATERMARK_INTERVAL_MS,
}: {
  email: string;
  /** Respaldo. Solo se muestra si el correo llega vacío */
  code: string;
  points?: 3 | 4;
  intervalMs?: number;
}) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setTick((value) => value + 1);
    }, intervalMs);
    return () => {
      clearInterval(timer);
    };
  }, [intervalMs]);

  const text = watermarkText(email, code);
  return (
    <div
      data-watermark=""
      data-tick={tick}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none"
      // El orden de apilado va también en línea, para que la vigilancia lo lea sin depender de la hoja de estilos
      style={{ zIndex: 10 }}
    >
      {/* La semilla de las posiciones es lo mismo que se muestra, el correo */}
      {watermarkPoints(text, tick, points).map((point) => (
        <span
          key={point.id}
          data-watermark-point=""
          className="absolute rounded bg-black/10 px-1 text-[0.7rem] leading-tight break-words text-white/45 sm:text-xs"
          style={{
            left: `${String(point.x)}%`,
            top: `${String(point.y)}%`,
            // El texto se parte en dos renglones antes de pasar del límite derecho del área segura
            maxWidth: `${String(WATERMARK_SAFE.right - point.x)}%`,
            textShadow: '0 0 2px rgba(0,0,0,0.6)',
          }}
        >
          {text}
        </span>
      ))}
    </div>
  );
}
