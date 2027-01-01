// De una a tres líneas sobre el mismo eje, para comparar semanas o ver actividad. Con dos o más hay leyenda, y cada una
// tiene su trazo y su marca además de su color. Al pasar el puntero o con las flechas sale el detalle de todas en ese
// momento, y para el lector de pantalla hay una tabla. Un hueco se deja como hueco, no se une ni se inventa
import { useId, useRef } from 'react';
import { uiText } from '@/i18n/lanes/ui';
import { cn } from '@/ui/cn';
import { useElementSize } from '@/ui/hooks/use-element-size';
import { axisTicks, coord, labelEvery } from './axisTicks';
import { useChartCursor } from './useChartCursor';

export interface SeriesPoint {
  /** Lo que se escribe bajo el eje, corto */
  label: string;
  /** El mismo momento con todas sus letras, para el detalle y la tabla */
  fullLabel: string;
  /** Un valor por línea, en el orden de names. null es que no hay dato */
  values: readonly (number | null)[];
}

type Shape = 'circle' | 'diamond' | 'square';

const STYLES: readonly { stroke: string; fill: string; dash?: string; shape: Shape }[] = [
  { stroke: 'stroke-series-1', fill: 'fill-series-1', shape: 'circle' },
  { stroke: 'stroke-series-2', fill: 'fill-series-2', dash: '6 4', shape: 'diamond' },
  { stroke: 'stroke-series-3', fill: 'fill-series-3', dash: '2 4', shape: 'square' },
];

const FALLBACK = { width: 560, height: 224 };
const PAD = { top: 12, right: 16, bottom: 26 };
const INTERVALS = 4;

export function SeriesLines({
  points,
  names,
  caption,
  value,
  tick = value,
  whole = false,
  empty,
  legend = true,
  className,
}: {
  points: readonly SeriesPoint[];
  /** El nombre de cada línea. Hasta tres, siempre en el mismo orden para que no cambien de color */
  names: readonly string[];
  /** Qué muestra la gráfica, para el lector de pantalla */
  caption: string;
  /** Cómo se escribe un valor en el detalle y la tabla */
  value: (value: number) => string;
  /** Cómo se escribe una marca del eje, más corto */
  tick?: (value: number) => string;
  /** Solo enteros en el eje */
  whole?: boolean;
  /** Lo que se dice sin datos */
  empty: string;
  /** false cuando quien la usa pone SeriesLegend en otro lado, como en el renglón del título */
  legend?: boolean;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(box, FALLBACK);
  const hintId = useId();
  const lines = names.slice(0, STYLES.length);
  const all = points.flatMap((point) =>
    point.values.slice(0, lines.length).filter((item) => item !== null),
  );
  const ticks = axisTicks(Math.max(0, ...all), INTERVALS, whole);
  const top = ticks.at(-1) ?? 1;
  // El eje aparta lo que ocupa su marca más larga
  const x0 = 14 + Math.max(...ticks.map((item) => tick(item).length)) * 7;
  const x1 = Math.max(width - PAD.right, x0 + 1);
  const y0 = PAD.top;
  const y1 = Math.max(height - PAD.bottom, y0 + 1);
  const x = (index: number) =>
    points.length > 1 ? x0 + 6 + ((x1 - x0 - 6) * index) / (points.length - 1) : (x0 + x1) / 2;
  const y = (item: number) => y1 - (Math.max(item, 0) / top) * (y1 - y0);
  const { active, handlers } = useChartCursor(points.length, x(0), x(points.length - 1), width);
  const detail = active === null ? undefined : points[active];
  const every = labelEvery(points.length, x1 - x0, 56);
  const marked = points.length > 0 && (x1 - x0) / points.length >= 22;
  const read = (item: number | null | undefined) =>
    item === null || item === undefined ? uiText.chart.noValue : value(item);

  if (all.length === 0) {
    return (
      <p className={cn('grid min-h-40 place-items-center text-center text-fg-muted', className)}>
        {empty}
      </p>
    );
  }

  return (
    <div className={cn('relative flex min-h-56 min-w-0 flex-col gap-2', className)}>
      {legend && lines.length > 1 ? <SeriesLegend names={lines} /> : null}
      <div ref={box} className="relative min-h-44 flex-1">
        {/* Va suelta sobre su caja para que medirla no la haga crecer */}
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${String(width)} ${String(height)}`}
          role="img"
          aria-label={caption}
          aria-describedby={hintId}
          tabIndex={0}
          {...handlers}
          className="absolute inset-0 block touch-pan-y rounded-md font-sans text-fg-muted"
        >
          {ticks.map((item) => (
            <g key={item}>
              <line x1={x0} x2={x1} y1={y(item)} y2={y(item)} className="stroke-line" />
              <text x={x0 - 8} y={y(item) + 4} textAnchor="end" fontSize={11} fill="currentColor">
                {tick(item)}
              </text>
            </g>
          ))}
          {points.map((point, index) =>
            // La última siempre se escribe y desde ahí se cuentan las demás
            (points.length - 1 - index) % every === 0 ? (
              <text
                key={index}
                x={x(index)}
                y={height - 8}
                textAnchor={index === points.length - 1 && points.length > 1 ? 'end' : 'middle'}
                fontSize={11}
                fill="currentColor"
              >
                {point.label}
              </text>
            ) : null,
          )}
          {active === null ? null : (
            <line x1={x(active)} x2={x(active)} y1={y0} y2={y1} className="stroke-line-strong" />
          )}
          {lines.map((name, line) => {
            const style = STYLES[line];
            if (!style) return null;
            return (
              <g key={name}>
                <path
                  d={linePath(points, line, x, y)}
                  fill="none"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray={style.dash}
                  className={style.stroke}
                />
                {points.map((point, index) => {
                  const item = point.values[line];
                  if (item === null || item === undefined) return null;
                  // Un dato solo entre dos huecos no tiene línea, así que su marca siempre se pinta
                  const alone =
                    (points[index - 1]?.values[line] ?? null) === null &&
                    (points[index + 1]?.values[line] ?? null) === null;
                  return marked || alone || index === active ? (
                    <Marker
                      key={index}
                      shape={style.shape}
                      x={x(index)}
                      y={y(item)}
                      size={index === active ? 5 : 4}
                      className={cn(style.fill, 'stroke-surface')}
                    />
                  ) : null;
                })}
              </g>
            );
          })}
        </svg>
        {detail && active !== null ? (
          <div
            aria-hidden
            className="pointer-events-none absolute top-1 z-10 flex w-max max-w-52 flex-col gap-1 rounded-md border border-line bg-surface px-3 py-2 text-sm shadow-raised"
            style={
              // Se pone del lado donde hay espacio para no tapar el punto
              x(active) > width / 2 ? { right: width - x(active) + 12 } : { left: x(active) + 12 }
            }
          >
            <span className="text-fg-muted">{detail.fullLabel}</span>
            {lines.map((name, index) => (
              <span key={name} className="flex items-center gap-2 text-fg-muted">
                {lines.length > 1 ? <Key index={index} /> : null}
                <strong className="text-fg">{read(detail.values[index])}</strong>
                {lines.length > 1 ? name : null}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <p id={hintId} className="sr-only">
        {uiText.chart.hint}
      </p>
      <p aria-live="polite" className="sr-only">
        {detail
          ? [
              detail.fullLabel,
              ...lines.map((name, index) => `${name}, ${read(detail.values[index])}`),
            ].join('. ')
          : ''}
      </p>
      {/* La tabla va dentro de una caja, porque sola no respeta el ancho de sr-only y ensancha la página */}
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <td />
              {lines.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {points.map((point, index) => (
              <tr key={index}>
                <th scope="row">{point.fullLabel}</th>
                {lines.map((name, line) => (
                  <td key={name}>{read(point.values[line])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** La leyenda. El lector de pantalla no la oye, porque la tabla ya trae los nombres */
export function SeriesLegend({
  names,
  className,
}: {
  names: readonly string[];
  className?: string;
}) {
  return (
    <ul
      aria-hidden
      className={cn(
        'm-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-sm text-fg-muted',
        className,
      )}
    >
      {names.slice(0, STYLES.length).map((name, index) => (
        <li key={name} className="flex items-center gap-1.5">
          <Key index={index} />
          {name}
        </li>
      ))}
    </ul>
  );
}

/** El trazo de una línea. Después de un hueco empieza otra vez con M, así no lo cruza */
function linePath(
  points: readonly SeriesPoint[],
  line: number,
  x: (index: number) => number,
  y: (value: number) => number,
): string {
  let open = false;
  return points
    .map((point, index) => {
      const item = point.values[line];
      if (item === null || item === undefined) {
        open = false;
        return '';
      }
      const step = `${open ? 'L' : 'M'}${coord(x(index))} ${coord(y(item))}`;
      open = true;
      return step;
    })
    .join('');
}

function Marker({
  shape,
  x,
  y,
  size,
  className,
}: {
  shape: Shape;
  x: number;
  y: number;
  size: number;
  className: string;
}) {
  if (shape === 'circle') {
    return <circle cx={x} cy={y} r={size} strokeWidth={2} className={className} />;
  }
  const s = shape === 'diamond' ? size + 1 : size;
  const d =
    shape === 'diamond'
      ? `M${coord(x)} ${coord(y - s)}L${coord(x + s)} ${coord(y)}L${coord(x)} ${coord(y + s)}L${coord(x - s)} ${coord(y)}Z`
      : `M${coord(x - s)} ${coord(y - s)}H${coord(x + s)}V${coord(y + s)}H${coord(x - s)}Z`;
  return <path d={d} strokeWidth={2} className={className} />;
}

/** La marca de una línea con su trazo, para la leyenda y el detalle */
function Key({ index }: { index: number }) {
  const style = STYLES[index];
  if (!style) return null;
  return (
    <svg width={26} height={12} aria-hidden className="shrink-0">
      <line
        x1={1}
        x2={25}
        y1={6}
        y2={6}
        strokeWidth={2}
        strokeDasharray={style.dash}
        className={style.stroke}
      />
      <Marker
        shape={style.shape}
        x={13}
        y={6}
        size={3.5}
        className={cn(style.fill, 'stroke-surface')}
      />
    </svg>
  );
}
