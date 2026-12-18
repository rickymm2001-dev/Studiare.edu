// La racha de pregrado en Progreso. Dice cuántos días llevas, tu mejor racha y, sobre todo, qué cuenta. Un día
// cuenta con repasar tarjetas, ver una clase o enviar un cuestionario, y aquí se ve cuál de las tres ya hiciste hoy
import { Check, Circle, Flame } from 'lucide-react';
import type { DayReasons, StreakState } from '@/engines/streak';
import { landingLaneText } from '@/i18n/lanes/landing';
import { Card } from '@/ui/components/card';
import { cn } from '@/ui/cn';

const text = landingLaneText.progress.streak;

const ITEMS = ['cards', 'lesson', 'quiz'] as const;

export function StudyStreakCard({
  streak,
  today,
  className,
}: {
  streak: StreakState;
  /** Lo que ya hizo hoy el alumno */
  today: DayReasons;
  className?: string;
}) {
  return (
    <Card
      lift={false}
      aria-labelledby="progreso-racha"
      className={cn('flex flex-col gap-4', className)}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent [&_svg]:size-5"
        >
          <Flame />
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 id="progreso-racha" className="text-base font-bold text-fg">
            {text.title}
          </h2>
          <p className="text-3xl leading-none font-extrabold tracking-tight text-fg tabular-nums">
            {text.days(streak.current)}
          </p>
        </div>
        <p className="text-sm text-fg-muted sm:ml-auto">{text.best(streak.best)}</p>
      </div>
      <p className="text-sm text-fg">{text.rule}</p>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-bold text-fg">{text.todayTitle}</h3>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 sm:flex-row sm:flex-wrap sm:gap-x-6">
          {ITEMS.map((item) => {
            const done = today[item];
            return (
              <li key={item} data-done={done} className="flex items-center gap-2 text-sm">
                <span
                  aria-hidden
                  className={cn('shrink-0 [&_svg]:size-4', done ? 'text-success' : 'text-fg-muted')}
                >
                  {done ? <Check /> : <Circle />}
                </span>
                <span className={done ? 'font-semibold text-fg' : 'text-fg-muted'}>
                  {text.items[item]}
                </span>
                <span className="sr-only">{done ? text.done : text.pending}</span>
              </li>
            );
          })}
        </ul>
        <p className="text-sm font-semibold text-fg" role="status">
          {streak.todayMet ? text.todayDone : text.todayPending}
        </p>
      </div>
      <p className="text-xs text-fg-muted">{text.deviceNote}</p>
    </Card>
  );
}
