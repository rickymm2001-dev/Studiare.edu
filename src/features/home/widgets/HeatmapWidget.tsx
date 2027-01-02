// Heatmap de estudio (9.3). Calendario por día con intensidad por actividad y resumen en texto para
// lectores de pantalla. Dividido por meses con el nombre del mes arriba (D-065). Rango de 90, 180
// o 365 días y métrica configurables (9.1). En Inicio las celdas se estiran para ocupar todo el ancho
// (D-117), y en el teléfono, donde el año no cabe, se desplaza de lado. A la izquierda va la inicial
// de cada día, de lunes a domingo. Las celdas usan la escala de cinco pasos de la paleta (D-128).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { StudySignals } from '@/engines/streak';
import { addDays, daysBetween } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import type { Snapshot } from '../snapshot';

import type { HeatmapSettings } from './heatmapSettings';

/** Día largo en español, como miércoles 14 de octubre */
function longDayLabel(day: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Escala de cinco pasos de los tokens heatmap-0 a heatmap-4 (D-128), del día sin actividad al más
 * activo. Cada modo tiene sus propios tonos, así el oscuro no depende de transparencias
 */
const HEATMAP_LEVELS = [
  'bg-heatmap-0',
  'bg-heatmap-1',
  'bg-heatmap-2',
  'bg-heatmap-3',
  'bg-heatmap-4',
] as const;
/** Separación entre celdas, en px */
const CELL_GAP = 3;
/**
 * Ancho mínimo de un mes que se estira. Las celdas miden al menos 12 px en el teléfono, donde el
 * calendario se desplaza, y 8 px en computadora, para que el año quepa desde 1024 px
 */
const MONTH_MIN =
  'min-w-[calc(var(--weeks)*12px_+_(var(--weeks)_-_1)*3px)] lg:min-w-[calc(var(--weeks)*8px_+_(var(--weeks)_-_1)*3px)]';

const NO_STUDY_DAYS: Readonly<Record<string, StudySignals>> = {};

export function HeatmapWidget({
  snapshot,
  settings,
  since,
  studyDays = NO_STUDY_DAYS,
  summaryAtEnd = false,
  fluid = false,
  capped = false,
  detailLink,
  header,
}: {
  snapshot: Snapshot;
  settings: HeatmapSettings;
  /** Día de estudio en que empezó el alumno, para el rango automático */
  since: string;
  /**
   * Clases vistas y cuestionarios enviados por día. En pregrado cuentan como actividad igual que en la racha. Sin ellos
   * solo cuenta la métrica
   */
  studyDays?: Readonly<Record<string, StudySignals>>;
  /** El resumen en texto va abajo, junto a la escala, como en el diseño de Inicio (D-116) */
  summaryAtEnd?: boolean;
  /** Las celdas crecen hasta llenar el ancho, como en Inicio (D-117) */
  fluid?: boolean;
  /** Con fluid, las celdas dejan de crecer cerca de los 16 px y el resumen va a un lado, como en Cómo vas */
  capped?: boolean;
  /**
   * El título de la tarjeta. Con él, la escala de Menos a Más sube a su misma fila, como en el diseño
   * de Inicio (D-150), y abajo solo queda el resumen
   */
  header?: ReactNode;
  /**
   * Un enlace que sigue al resumen. El detalle de cada día del calendario solo se alcanza con ratón o
   * toque, porque es un calendario oculto al lector de pantalla, así que este enlace lleva a donde ese
   * detalle sí es accesible. Lo pone quien lo usa, porque el enlace necesita el enrutador
   */
  detailLink?: ReactNode;
}) {
  // En el teléfono el año no cabe. Se abre en lo más reciente, que es lo que importa
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [snapshot.today]);
  // Rango automático. Del primer día del mes en que empezó, o de su primera actividad si es antes,
  // hasta hoy. Así el calendario crece mes con mes
  const [selected, setSelected] = useState<string | null>(null);
  const firstActivity = Object.keys(snapshot.activity).sort()[0] ?? since;
  const start = `${(firstActivity < since ? firstActivity : since).slice(0, 7)}-01`;
  const length =
    settings.range === 'auto' ? daysBetween(start, snapshot.today) + 1 : settings.range;
  const days = Array.from({ length }, (_, index) => addDays(snapshot.today, index - length + 1));
  const values = days.map((day) => snapshot.activity[day]?.[settings.metric] ?? 0);
  const max = Math.max(1, ...values);
  const studied = (day: string) => {
    const signals = studyDays[day];
    return signals !== undefined && (signals.lesson || signals.quiz);
  };
  const metricName = (n: number) =>
    n === 1
      ? t.widgets.heatmap.metricsOne[settings.metric]
      : t.widgets.heatmap.metrics[settings.metric].toLowerCase();
  const active = days.filter((day, index) => (values[index] ?? 0) > 0 || studied(day)).length;
  // Los días de antes de que empezara no cuentan en su contra. El calendario sí los pinta, para llenar su ancho
  const firstCounted = [firstActivity, ...Object.keys(studyDays), since].sort()[0] ?? since;
  const counted = Math.min(length, Math.max(1, daysBetween(firstCounted, snapshot.today) + 1));
  const total = values.reduce((sum, value) => sum + value, 0);
  // Un bloque por mes. Cada bloque tiene columnas por semana que empiezan en lunes
  const months: { key: string; label: string; weeks: (string | null)[][] }[] = [];
  for (const day of days) {
    const key = day.slice(0, 7);
    let month = months.at(-1);
    if (month?.key !== key) {
      const firstWeekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
      month = { key, label: MONTHS[Number(day.slice(5, 7)) - 1] ?? key, weeks: [[]] };
      for (let pad = 0; pad < firstWeekday; pad += 1) month.weeks[0]?.push(null);
      months.push(month);
    }
    let week = month.weeks.at(-1) as (string | null)[];
    if (week.length === 7) {
      week = [];
      month.weeks.push(week);
    }
    week.push(day);
  }
  // Un día con clase o cuestionario y sin la métrica lleva el primer paso, para que no se vea vacío
  const levelOf = (day: string) => {
    const value = snapshot.activity[day]?.[settings.metric] ?? 0;
    if (value === 0) return studied(day) ? 1 : 0;
    return Math.min(4, Math.ceil((value / max) * 4));
  };
  const cell = fluid ? 'aspect-square w-full' : 'size-3';
  const square = (day: string | null, key: string) => {
    if (day === null) return <span key={key} className={cell} />;
    const value = snapshot.activity[day]?.[settings.metric] ?? 0;
    return (
      <span
        key={day}
        // Tocar un día dice sus cifras debajo, porque en el teléfono no hay cursor para el título.
        // No es un botón porque todo el calendario va oculto al lector de pantalla, que lee el resumen
        // y tiene el enlace del detalle accesible
        onClick={() => {
          setSelected((current) => (current === day ? null : day));
        }}
        title={t.widgets.heatmap.cell(day, value, metricName(value))}
        className={cn(
          cell,
          fluid ? 'rounded-[4px]' : 'rounded-[3px]',
          HEATMAP_LEVELS[levelOf(day)],
          day === snapshot.today && 'ring-1 ring-fg',
          day === selected && 'ring-2 ring-indicator',
          'cursor-pointer',
        )}
      />
    );
  };

  const summary = (
    <p className="text-sm text-fg-muted">
      {t.widgets.heatmap.summary(active, counted, total, metricName(total))}
      {detailLink ? <> {detailLink}</> : null}
    </p>
  );
  const scale = (
    <div className="flex items-center gap-1 text-xs text-fg-muted" aria-hidden>
      <span>{t.widgets.heatmap.less}</span>
      {HEATMAP_LEVELS.map((level) => (
        <span key={level} className={cn('size-3 rounded-[3px]', level)} />
      ))}
      <span>{t.widgets.heatmap.more}</span>
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      {header ? (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          {header}
          {scale}
        </div>
      ) : null}
      {summaryAtEnd ? null : summary}
      <div
        className={cn('flex min-w-0 flex-col gap-2', capped && 'lg:flex-row lg:items-end lg:gap-8')}
      >
        <div
          ref={scroller}
          className={cn('min-w-0 overflow-x-auto', capped && 'w-full max-w-[38rem] shrink-0')}
          aria-hidden
        >
          <div className={cn('flex gap-2', fluid && 'w-full')}>
            {/* Inicial de cada día. Se estira a la altura de los meses y reparte siete filas iguales,
              así cada letra queda frente a su fila aunque las celdas cambien de tamaño. Las letras no
              cuentan para la altura, porque con celdas chicas la estiraban y se corrían. Se queda
              pegada a la izquierda cuando el calendario se desplaza en el teléfono */}
            <div className="sticky left-0 z-10 flex shrink-0 flex-col gap-1 bg-surface pr-0.5">
              <span className="h-3" />
              <div
                className="grid grow gap-[3px]"
                style={{ gridTemplateRows: 'repeat(7, minmax(0, 1fr))' }}
              >
                {t.widgets.heatmap.weekdays.map((letter, index) => (
                  <span
                    key={index}
                    className="flex h-0 items-center justify-end self-center text-xs leading-none font-semibold text-fg-muted"
                  >
                    <span>{letter}</span>
                  </span>
                ))}
              </div>
            </div>
            {months.map((month, monthIndex) => {
              const weeks = month.weeks.length;
              // En los primeros días del mes la última columna es más angosta que su nombre. El nombre se
              // recarga a la derecha y crece hacia el mes anterior, si no el calendario se desborda
              const narrowEnd = weeks === 1 && monthIndex > 0 && monthIndex === months.length - 1;
              // Cada mes crece en proporción a sus semanas, así todas las celdas miden lo mismo
              const grow: CSSProperties | undefined = fluid
                ? ({
                    flex: `${String(weeks)} 1 ${String((weeks - 1) * CELL_GAP)}px`,
                    '--weeks': weeks,
                  } as CSSProperties)
                : undefined;
              return (
                <div
                  key={month.key}
                  className={cn('flex flex-col gap-1', fluid && MONTH_MIN)}
                  style={grow}
                >
                  <span
                    className={cn(
                      'h-3 text-xs leading-3 font-semibold tracking-wide text-fg-muted',
                      narrowEnd && 'self-end',
                    )}
                  >
                    {month.label}
                  </span>
                  {fluid ? (
                    <div
                      className="grid grid-flow-col gap-[3px]"
                      style={{
                        gridTemplateColumns: `repeat(${String(weeks)}, minmax(0, 1fr))`,
                        gridTemplateRows: 'repeat(7, auto)',
                      }}
                    >
                      {month.weeks.flatMap((week, weekIndex) =>
                        week.map((day, dayIndex) =>
                          square(day, `${String(weekIndex)}-${String(dayIndex)}`),
                        ),
                      )}
                    </div>
                  ) : (
                    <div className="flex gap-[3px]">
                      {month.weeks.map((week, weekIndex) => (
                        <div key={weekIndex} className="flex flex-col gap-[3px]">
                          {week.map((day, dayIndex) => square(day, String(dayIndex)))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          {selected ? (
            <p role="status" className="text-sm font-medium">
              {t.widgets.heatmap.detail(
                longDayLabel(selected),
                snapshot.activity[selected]?.cards ?? 0,
                snapshot.activity[selected]?.questions ?? 0,
                snapshot.activity[selected]?.focusMinutes ?? 0,
              )}
              {studyDays[selected]?.lesson ? ` ${t.widgets.heatmap.lesson}` : null}
              {studyDays[selected]?.quiz ? ` ${t.widgets.heatmap.quiz}` : null}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {summaryAtEnd ? summary : <span />}
            {header ? null : scale}
          </div>
        </div>
      </div>
    </div>
  );
}
