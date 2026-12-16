// La ruta de la clase. Una franja compacta debajo del encabezado con los pasos para dominar la clase (ver el video,
// apuntar, hacer tarjetas y ponerte a prueba), cada uno con lo que ya llevas, y a la derecha las herramientas para
// concentrarte (Pomodoro y video amplio). Cada paso es un botón que te lleva a donde se hace. Lo hecho sale de lo
// que el alumno ya tiene, nunca se marca a mano
import { Check, Maximize2, Minimize2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';

const text = lessonLaneText.route;
const focus = lessonLaneText.focus;

export type RouteStepId = 'video' | 'notes' | 'cards' | 'quiz';

export interface RouteStep {
  id: RouteStepId;
  done: boolean;
  /** Lo que ya llevas, en pocas palabras. Pendiente si nada */
  state: string;
}

/** Anillo de avance con el número de pasos hechos al centro */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const radius = 16;
  const length = 2 * Math.PI * radius;
  const share = total > 0 ? done / total : 0;
  return (
    <span
      role="img"
      aria-label={text.progressLabel(done, total)}
      className="relative inline-flex size-11 shrink-0 items-center justify-center"
    >
      <svg viewBox="0 0 40 40" className="size-11 -rotate-90" aria-hidden>
        <circle cx="20" cy="20" r={radius} fill="none" strokeWidth="4" className="stroke-line" />
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - share)}
          className={cn(
            'transition-[stroke-dashoffset] duration-500',
            done === total ? 'stroke-success' : 'stroke-indicator',
          )}
        />
      </svg>
      <span aria-hidden className="absolute text-xs font-bold text-heading tabular-nums">
        {text.progress(done, total)}
      </span>
    </span>
  );
}

export function LessonRoute({
  steps,
  onStep,
  wide,
  onToggleWide,
  tools,
  className,
}: {
  steps: readonly RouteStep[];
  onStep: (id: RouteStepId) => void;
  /** Solo en computadora. null no muestra el botón */
  wide: boolean | null;
  onToggleWide: () => void;
  /** El Pomodoro, cuando hay sesión */
  tools?: ReactNode;
  className?: string;
}) {
  const done = steps.filter((step) => step.done).length;
  const all = steps.length > 0 && done === steps.length;
  return (
    <section
      aria-labelledby="clase-ruta"
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3 shadow-card lg:flex-nowrap lg:gap-4 lg:px-4',
        className,
      )}
    >
      <div className="order-1 flex min-w-0 flex-1 items-center gap-3 lg:flex-none lg:shrink-0">
        <ProgressRing done={done} total={steps.length} />
        <div className="flex min-w-0 flex-col">
          <h2
            id="clase-ruta"
            className="text-sm leading-tight font-bold text-balance text-heading lg:max-w-[8.5rem]"
          >
            {text.title}
          </h2>
          {all ? (
            <p role="status" className="text-xs leading-tight text-success">
              {text.allDone}
            </p>
          ) : null}
        </div>
      </div>
      <ol
        aria-label={text.listLabel}
        className="order-3 -mx-3 my-0 flex min-w-0 basis-[calc(100%+1.5rem)] list-none gap-2 overflow-x-auto px-3 pb-0.5 lg:order-2 lg:mx-0 lg:basis-auto lg:flex-1 lg:px-0 lg:pb-0"
      >
        {steps.map((step, index) => (
          <li key={step.id} className="shrink-0 lg:min-w-0 lg:flex-1 lg:shrink">
            <button
              type="button"
              onClick={() => {
                onStep(step.id);
              }}
              aria-label={text.stepLabel(text.steps[step.id], step.state, step.done)}
              className={cn(
                'flex min-h-11 w-full items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-offset-2',
                step.done
                  ? 'border-success/40 bg-success-soft hover:border-success'
                  : 'border-line bg-surface hover:border-indicator hover:bg-primary-soft',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  step.done ? 'bg-success text-surface' : 'bg-primary-soft text-primary-ink',
                )}
              >
                {step.done ? <Check className="size-3.5" strokeWidth={3} /> : index + 1}
              </span>
              <span aria-hidden className="flex min-w-0 flex-col">
                <span className="truncate text-sm leading-tight font-semibold text-fg">
                  {text.steps[step.id]}
                </span>
                <span
                  className={cn(
                    'truncate text-xs leading-tight',
                    step.done ? 'text-success' : 'text-fg-muted',
                  )}
                >
                  {step.state}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {/* Una sola copia de las herramientas. En el teléfono quedan en el renglón del título y en computadora al final */}
      <div className="order-2 flex shrink-0 items-center gap-1.5 lg:order-3">
        {tools}
        {wide !== null ? (
          <button
            type="button"
            onClick={onToggleWide}
            aria-pressed={wide}
            aria-label={wide ? focus.narrowLabel : focus.wideLabel}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-semibold text-primary-ink transition-colors hover:bg-primary-soft"
          >
            {wide ? (
              <Minimize2 aria-hidden className="size-4" />
            ) : (
              <Maximize2 aria-hidden className="size-4" />
            )}
            {wide ? focus.narrow : focus.wide}
          </button>
        ) : null}
      </div>
    </section>
  );
}
