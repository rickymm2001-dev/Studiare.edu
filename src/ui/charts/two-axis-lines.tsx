// Dos líneas con su propio eje, una medida a la izquierda y otra a la derecha, como la gráfica de ventas que dibujó
// Ricardo. Una lleva rombos y la otra círculos, así no se distinguen solo por el color. Al pasar el puntero o con las
// flechas del teclado sale el detalle de cada punto, y para el lector de pantalla hay una tabla
import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/ui/cn';
import { useElementSize } from '@/ui/hooks/use-element-size';
import { axisTicks, labelEvery } from './axisTicks';

export interface TwoAxisPoint {
  /** Lo que se escribe bajo el eje, corto */
  label: string;
  /** El mismo momento con todas sus letras, para el detalle y la tabla */
  fullLabel: string;
  left: number;
  right: number;
}

export interface TwoAxisSide {
  /** El nombre de la línea en la leyenda */
  name: string;
  /** El título del eje */
  axis: string;
  /** Cómo se escribe una marca del eje */
  tick: (value: number) => string;
  /** Cómo se escribe el valor en el detalle y la tabla */
  value: (value: number) => string;
  /** Solo enteros en el eje */
  whole?: boolean;
}

const FALLBACK = { width: 604, height: 400 };
const INTERVALS = 7;
const PAD = { top: 14, bottom: 66 };
/** Desde este ancho caben los títulos de los dos ejes */
const WIDE = 460;

export function TwoAxisLines({
  points,
  left,
  right,
  caption,
  hint,
  empty,
  className,
}: {
  points: readonly TwoAxisPoint[];
  left: TwoAxisSide;
  right: TwoAxisSide;
  caption: string;
  /** Cómo se recorre con el teclado */
  hint: string;
  /** Se escribe encima cuando todo está en cero */
  empty: string;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(box, FALLBACK);
  const [active, setActive] = useState<number | null>(null);
  const hintId = useId();

  const wide = width >= WIDE;
  const padLeft = wide ? 88 : 46;
  const padRight = wide ? 70 : 34;
  const x0 = padLeft;
  const x1 = Math.max(width - padRight, x0 + 1);
  const y0 = PAD.top;
  const y1 = Math.max(height - PAD.bottom, y0 + 1);

  const leftTicks = axisTicks(
    Math.max(0, ...points.map((point) => point.left)),
    INTERVALS,
    left.whole,
  );
  const rightTicks = axisTicks(
    Math.max(0, ...points.map((point) => point.right)),
    INTERVALS,
    right.whole,
  );
  const leftTop = leftTicks.at(-1) ?? 1;
  const rightTop = rightTicks.at(-1) ?? 1;
  const slot = (x1 - x0) / Math.max(points.length, 1);
  const x = (index: number) => x0 + slot * index + slot / 2;
  const yLeft = (value: number) => y1 - (value / leftTop) * (y1 - y0);
  const yRight = (value: number) => y1 - (value / rightTop) * (y1 - y0);
  const path = (y: (value: number) => number, key: 'left' | 'right') =>
    points.map((point, index) => `${round(x(index))},${round(y(point[key]))}`).join(' ');
  const every = labelEvery(points.length, x1 - x0, 22);
  const blank = points.every((point) => point.left === 0 && point.right === 0);
  // Con muchos puntos las marcas se enciman y la línea sola se lee mejor
  const marked = slot >= 9;
  const shown = active !== null && active < points.length ? active : null;
  const detail = shown === null ? undefined : points[shown];

  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * width;
    const index = Math.floor((at - x0) / slot);
    setActive(Math.min(Math.max(index, 0), points.length - 1));
  };
  const move = (event: KeyboardEvent) => {
    const last = points.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? Math.min((shown ?? -1) + 1, last)
        : event.key === 'ArrowLeft'
          ? Math.max((shown ?? last + 1) - 1, 0)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : event.key === 'Escape'
                ? null
                : undefined;
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
  };

  return (
    <div className={cn('relative flex min-h-72 flex-col', className)}>
      <Legend left={left.name} right={right.name} />
      <div ref={box} className="relative min-h-64 flex-1">
        {/* Va suelta sobre su caja para que medirla no la haga crecer */}
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${String(width)} ${String(height)}`}
          role="img"
          aria-label={caption}
          aria-describedby={hintId}
          tabIndex={0}
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={() => {
            setActive(null);
          }}
          onBlur={() => {
            setActive(null);
          }}
          onKeyDown={move}
          className="absolute inset-0 block touch-pan-y rounded-md font-sans text-fg-muted"
        >
          {leftTicks.map((tick, index) => {
            const y = yLeft(tick);
            return (
              <g key={index}>
                <line
                  x1={x0}
                  x2={x1}
                  y1={y}
                  y2={y}
                  className="stroke-line"
                  strokeWidth={index === 0 ? 0 : 1}
                />
                <line x1={x0 - 5} x2={x0} y1={y} y2={y} className="stroke-fg-muted" />
                <line x1={x1} x2={x1 + 5} y1={y} y2={y} className="stroke-fg-muted" />
                <text
                  x={x0 - 9}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={wide ? 12 : 10}
                  fill="currentColor"
                >
                  {left.tick(tick)}
                </text>
                <text x={x1 + 9} y={y + 4} fontSize={wide ? 12 : 10} fill="currentColor">
                  {right.tick(rightTicks[index] ?? 0)}
                </text>
              </g>
            );
          })}
          <path
            d={`M${round(x0)} ${round(y0)}V${round(y1)}H${round(x1)}V${round(y0)}`}
            fill="none"
            className="stroke-fg-muted"
          />
          {wide ? (
            <>
              <AxisTitle x={14} y={(y0 + y1) / 2} text={left.axis} />
              <AxisTitle x={width - 14} y={(y0 + y1) / 2} text={right.axis} />
            </>
          ) : null}
          {points.map((point, index) =>
            // La última siempre se escribe y desde ahí se cuentan las demás
            (points.length - 1 - index) % every === 0 ? (
              <text
                key={index}
                transform={`translate(${round(x(index) + 4)} ${round(y1 + 10)}) rotate(-90)`}
                textAnchor="end"
                fontSize={wide ? 12 : 10}
                fill="currentColor"
              >
                {point.label}
              </text>
            ) : null,
          )}
          {shown === null ? null : (
            <line
              x1={x(shown)}
              x2={x(shown)}
              y1={y0}
              y2={y1}
              className="stroke-line-strong"
              strokeDasharray="3 3"
            />
          )}
          {points.length > 0 ? (
            <>
              <polyline
                points={path(yRight, 'right')}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                className="stroke-chart-people"
              />
              <polyline
                points={path(yLeft, 'left')}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                className="stroke-chart-income"
              />
            </>
          ) : null}
          {points.map((point, index) =>
            marked || index === shown ? (
              <g key={index}>
                <circle
                  cx={x(index)}
                  cy={yRight(point.right)}
                  r={index === shown ? 5 : 4}
                  strokeWidth={2}
                  className="fill-chart-people stroke-surface"
                />
                <Diamond
                  x={x(index)}
                  y={yLeft(point.left)}
                  size={index === shown ? 6 : 5}
                  className="fill-chart-income stroke-surface"
                />
              </g>
            ) : null,
          )}
        </svg>
        {blank ? (
          <p className="pointer-events-none absolute inset-x-12 top-1/3 text-center text-sm text-fg-muted">
            {empty}
          </p>
        ) : null}
        {detail && shown !== null ? (
          <div
            aria-hidden
            className="pointer-events-none absolute top-2 z-10 flex w-max max-w-44 flex-col gap-1 rounded-md border border-line bg-surface px-3 py-2 text-sm shadow-raised"
            style={
              // Se pone del lado donde hay espacio para no tapar el punto
              x(shown) > width / 2 ? { right: width - x(shown) + 12 } : { left: x(shown) + 12 }
            }
          >
            <span className="font-semibold text-fg">{detail.fullLabel}</span>
            <span className="flex items-center gap-2 text-fg">
              <Mark shape="diamond" />
              {left.value(detail.left)}
            </span>
            <span className="flex items-center gap-2 text-fg">
              <Mark shape="circle" />
              {right.value(detail.right)}
            </span>
          </div>
        ) : null}
      </div>
      <p id={hintId} className="sr-only">
        {hint}
      </p>
      <p aria-live="polite" className="sr-only">
        {detail
          ? `${detail.fullLabel}. ${left.value(detail.left)}. ${right.value(detail.right)}`
          : ''}
      </p>
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <td />
              <th scope="col">{left.name}</th>
              <th scope="col">{right.name}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point, index) => (
              <tr key={index}>
                <th scope="row">{point.fullLabel}</th>
                <td>{left.value(point.left)}</td>
                <td>{right.value(point.right)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const round = (value: number): string => String(Math.round(value * 10) / 10);

function AxisTitle({ x, y, text }: { x: number; y: number; text: string }) {
  return (
    <text
      transform={`translate(${round(x)} ${round(y)}) rotate(-90)`}
      textAnchor="middle"
      dominantBaseline="middle"
      fontSize={13}
      fontWeight={700}
      fill="currentColor"
    >
      {text}
    </text>
  );
}

function Diamond({
  x,
  y,
  size,
  className,
}: {
  x: number;
  y: number;
  size: number;
  className: string;
}) {
  const s = size;
  return (
    <path
      d={`M${round(x)} ${round(y - s)}L${round(x + s)} ${round(y)}L${round(x)} ${round(y + s)}L${round(x - s)} ${round(y)}Z`}
      strokeWidth={1.5}
      className={className}
    />
  );
}

/** La marca de una línea, con su trazo, para la leyenda y el detalle */
function Mark({ shape }: { shape: 'diamond' | 'circle' }) {
  const income = shape === 'diamond';
  return (
    <svg width={26} height={12} aria-hidden className="shrink-0">
      <line
        x1={0}
        x2={26}
        y1={6}
        y2={6}
        strokeWidth={2}
        className={income ? 'stroke-chart-income' : 'stroke-chart-people'}
      />
      {income ? (
        <Diamond x={13} y={6} size={5} className="fill-chart-income" />
      ) : (
        <circle cx={13} cy={6} r={4} className="fill-chart-people" />
      )}
    </svg>
  );
}

function Legend({ left, right }: { left: string; right: string }) {
  return (
    <div aria-hidden className="flex justify-center gap-5 text-sm text-fg-muted">
      <span className="flex items-center gap-1.5">
        <Mark shape="diamond" />
        {left}
      </span>
      <span className="flex items-center gap-1.5">
        <Mark shape="circle" />
        {right}
      </span>
    </div>
  );
}
