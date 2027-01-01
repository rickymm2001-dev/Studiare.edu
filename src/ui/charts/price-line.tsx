// La gráfica de precio, como en las aplicaciones de bolsa. Arriba el valor y cuánto cambió en el periodo, una sola línea
// que llena la caja y abajo los periodos. Al pasar el puntero o con las flechas, el valor de arriba pasa a ser el de ese
// momento. El eje no empieza en cero, así que sirve para ver cómo se movió un valor y no para comparar tamaños. Con un
// solo dato pinta un punto y sin datos lo dice, nunca completa con datos que no hay
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import { uiText } from '@/i18n/lanes/ui';
import { cn } from '@/ui/cn';
import { useElementSize } from '@/ui/hooks/use-element-size';
import { coord, labelEvery, labelGap, labelStart, spanTicks } from './axisTicks';
import { PRICE_RANGES, type PriceRange } from './priceRanges';
import { useChartCursor } from './useChartCursor';

export interface PricePoint {
  /** Lo que se escribe bajo el eje, corto */
  label: string;
  /** El mismo momento con todas sus letras */
  fullLabel: string;
  value: number;
}

const FALLBACK = { width: 560, height: 300 };
const PAD = { top: 14, right: 12, bottom: 26, left: 12 };
const INTERVALS = 3;
/** Con más puntos que estos la tabla para lector de pantalla y la ayuda del teclado cambian, para no oír cientos de renglones */
const MANY = 60;

/** Los puntos en que el valor cambia, con el primero y el último. Entre uno y otro no hay nada distinto que decir */
const changesOf = (points: readonly PricePoint[]): readonly PricePoint[] =>
  points.filter(
    (point, index) =>
      index === 0 || index === points.length - 1 || point.value !== points[index - 1]?.value,
  );

export function PriceLine({
  title,
  points,
  range,
  onRange,
  ranges = PRICE_RANGES,
  value,
  tick = value,
  baseline,
  rest,
  caption,
  empty,
  busy = false,
  className,
}: {
  /** Qué se mide, arriba del valor */
  title: string;
  points: readonly PricePoint[];
  range: PriceRange;
  onRange: (range: PriceRange) => void;
  ranges?: readonly PriceRange[];
  /** Cómo se escribe un valor */
  value: (value: number) => string;
  /** Cómo se escribe una marca del eje, más corto */
  tick?: (value: number) => string;
  /** Contra qué se compara. Si falta, contra el primer punto. En una suma que empieza de cero va 0 */
  baseline?: number;
  /**
   * Lo que va arriba mientras no se recorre ningún punto, para cuando el último no es la cifra que importa, como el total
   * de un periodo que se pinta por día. Con él, un punto lleva su valor y su fecha, sin decir cuánto cambió
   */
  rest?: { title: string; value: string; note: ReactNode };
  /** Qué muestra la gráfica, para el lector de pantalla */
  caption: string;
  /** Lo que va en el lugar de la gráfica si no hay puntos. También cabe un aviso con su botón */
  empty: ReactNode;
  /** Mientras llega otro periodo se queda la gráfica anterior, atenuada */
  busy?: boolean;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(box, FALLBACK);
  const id = useId();
  const values = points.map((point) => point.value);
  const ticks =
    values.length > 0 ? spanTicks(Math.min(...values), Math.max(...values), INTERVALS) : [];
  const low = ticks[0] ?? 0;
  const high = ticks.at(-1) ?? 1;
  const x0 = PAD.left;
  // Las marcas van a la derecha, donde termina la línea
  const x1 = Math.max(
    width - PAD.right - Math.max(0, ...ticks.map((item) => tick(item).length)) * 7,
    x0 + 1,
  );
  const y0 = PAD.top;
  const y1 = Math.max(height - PAD.bottom, y0 + 1);
  const single = points.length === 1;
  const x = (index: number) =>
    single ? (x0 + x1) / 2 : x0 + ((x1 - x0) * index) / Math.max(points.length - 1, 1);
  const y = (item: number) => y1 - ((item - low) / (high - low || 1)) * (y1 - y0);
  const { active, handlers } = useChartCursor(points.length, x0, x1, width);

  const current = points[active ?? points.length - 1];
  const detail = active === null ? undefined : points[active];
  const resting = detail ? undefined : rest;
  const base = baseline ?? points[0]?.value ?? 0;
  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${coord(x(index))} ${coord(y(point.value))}`)
    .join('');
  const many = points.length > MANY;
  const every = labelEvery(points.length, x1 - x0, labelGap(points.map((point) => point.label)));

  return (
    <section
      aria-labelledby={`${id}-titulo`}
      aria-busy={busy}
      className={cn('flex min-h-80 min-w-0 flex-col gap-3', className)}
    >
      <div className="flex flex-col gap-0.5">
        <h3 id={`${id}-titulo`} className="m-0 text-base font-semibold text-fg-muted">
          {resting?.title ?? title}
        </h3>
        {current ? (
          <>
            <p className="m-0 text-4xl font-extrabold tracking-tight text-fg tabular-nums">
              {resting?.value ?? value(current.value)}
            </p>
            <div
              className={cn(
                'flex flex-wrap items-start gap-x-2 text-sm text-fg-muted',
                // En lo angosto la nota ocupa dos renglones. El punto guarda el mismo lugar para que la gráfica no brinque
                rest && 'min-h-5 max-[26rem]:min-h-10',
              )}
            >
              {rest ? null : <Change delta={current.value - base} base={base} value={value} />}
              {resting?.note}
              {detail ? <span aria-hidden>{detail.fullLabel}</span> : null}
            </div>
          </>
        ) : null}
      </div>

      <div
        ref={box}
        className={cn(
          'relative min-h-44 flex-1 transition-opacity duration-(--enarm-t-base)',
          // Lo que se atenúa es la gráfica de antes. El aviso de que está cargando se lee completo
          busy && points.length > 0 && 'opacity-50',
        )}
      >
        {points.length === 0 ? (
          <div className="absolute inset-0 grid place-items-center text-center text-fg-muted">
            {empty}
          </div>
        ) : (
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${String(width)} ${String(height)}`}
            role="img"
            aria-label={caption}
            aria-describedby={`${id}-ayuda`}
            tabIndex={0}
            {...handlers}
            className="absolute inset-0 block touch-pan-y rounded-md font-sans text-fg-muted"
          >
            {ticks.map((item) => (
              <g key={item}>
                <line x1={x0} x2={x1} y1={y(item)} y2={y(item)} className="stroke-line" />
                <text x={x1 + 8} y={y(item) + 4} fontSize={11} fill="currentColor">
                  {tick(item)}
                </text>
              </g>
            ))}
            {points.map((point, index) => {
              if ((points.length - 1 - index) % every !== 0) return null;
              const last = !single && index === points.length - 1;
              const first = !single && index === 0;
              return (
                <text
                  key={index}
                  x={last || first ? x(index) : labelStart(x(index), point.label)}
                  y={height - 8}
                  textAnchor={last ? 'end' : first ? 'start' : 'middle'}
                  fontSize={11}
                  fill="currentColor"
                >
                  {point.label}
                </text>
              );
            })}
            {single ? null : (
              <>
                {/* Un solo tono muy claro bajo la línea, sin degradado. Solo si el eje parte de cero, porque un área
                    recortada hace ver el cambio más grande de lo que es */}
                {low === 0 ? (
                  <path
                    d={`${line}V${coord(y1)}H${coord(x0)}Z`}
                    fillOpacity={0.1}
                    className="fill-series-1"
                  />
                ) : null}
                <path
                  d={line}
                  fill="none"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className="stroke-series-1"
                />
              </>
            )}
            {active === null ? null : (
              <line x1={x(active)} x2={x(active)} y1={y0} y2={y1} className="stroke-line-strong" />
            )}
            {current ? (
              <circle
                cx={x(active ?? points.length - 1)}
                cy={y(current.value)}
                r={5}
                strokeWidth={2}
                className="fill-series-1 stroke-surface"
              />
            ) : null}
          </svg>
        )}
      </div>

      {/* Los ocho siempre a la vista. En una fila piden 374 px, así que por debajo de 384 van en dos renglones de cuatro.
          Manda el ancho de la gráfica y no el de la ventana, porque también vive en media pantalla. Al ser contenedor, su
          contenido no ensancha la página */}
      <div className="@container">
        <fieldset className="m-0 grid min-w-0 grid-cols-4 gap-0.5 rounded-[1.625rem] border-0 bg-muted p-1 @sm:flex">
          <legend className="sr-only">{uiText.chart.ranges}</legend>
          {ranges.map((item) => (
            <label
              key={item}
              className={cn(
                'press relative grid min-h-touch min-w-0 flex-1 cursor-pointer place-items-center rounded-full border border-transparent text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-focus',
                item === range
                  ? 'border-line-strong bg-surface text-heading'
                  : 'text-fg-muted hover:text-fg',
              )}
            >
              <input
                type="radio"
                name={`${id}-periodo`}
                value={item}
                checked={item === range}
                onChange={() => {
                  onRange(item);
                }}
                aria-label={`${item}, ${uiText.chart.rangeNames[item]}`}
                className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0"
              />
              <span aria-hidden>{item}</span>
            </label>
          ))}
        </fieldset>
      </div>

      <p id={`${id}-ayuda`} className="sr-only">
        {many ? uiText.chart.longHint : uiText.chart.hint}
      </p>
      <p aria-live="polite" className="sr-only">
        {detail ? `${detail.fullLabel}. ${value(detail.value)}` : ''}
      </p>
      {points.length > 0 ? (
        <div className="sr-only">
          <table>
            <caption>{many ? `${caption}. ${uiText.chart.changesOnly}` : caption}</caption>
            <tbody>
              {(many ? changesOf(points) : points).map((point, index) => (
                <tr key={index}>
                  <th scope="row">{point.fullLabel}</th>
                  <td>{value(point.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

/** Cuánto cambió. La flecha y las palabras lo dicen además del color, y sin base no hay porcentaje */
function Change({
  delta,
  base,
  value,
}: {
  delta: number;
  base: number;
  value: (value: number) => string;
}) {
  if (delta === 0) return <span>{uiText.chart.same}</span>;
  const up = delta > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  const percent =
    base > 0
      ? ` (${(Math.abs(delta) / base).toLocaleString('es-MX', { style: 'percent', maximumFractionDigits: 1 })})`
      : '';
  const amount = `${value(Math.abs(delta))}${percent}`;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 font-semibold',
        up ? 'text-success' : 'text-danger',
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      <span className="sr-only">{up ? uiText.chart.rose(amount) : uiText.chart.fell(amount)}</span>
      <span aria-hidden>{amount}</span>
    </span>
  );
}
