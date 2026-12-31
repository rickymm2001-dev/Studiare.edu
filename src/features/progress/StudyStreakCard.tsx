// La racha de pregrado en Progreso. Dice cuántos días llevas, tu mejor racha y, sobre todo, qué cuenta. Un día
// cuenta con repasar tarjetas, ver una clase o enviar un cuestionario, y aquí se ve cuál de las tres ya hiciste hoy
import { Check, Circle, Flame } from 'lucide-react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import type { DayReasons, StreakState } from '@/engines/streak';
import { addDays } from '@/engines/studyDay';
import { landingLaneText } from '@/i18n/lanes/landing';
import { progressStudentText } from '@/i18n/lanes/progressStudent';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { cn } from '@/ui/cn';

const text = landingLaneText.progress.streak;

const weekday = new Intl.DateTimeFormat('es-MX', { weekday: 'narrow', timeZone: 'UTC' });
const ITEMS = ['cards', 'lesson', 'quiz'] as const;

export function StudyStreakCard({
  streak,
  today,
  day,
  className,
}: {
  streak: StreakState;
  /** Lo que ya hizo hoy el alumno */
  today: DayReasons;
  /** El día de estudio de hoy, AAAA-MM-DD. Con él salen los últimos siete días en puntos y el atajo a repasar */
  day?: string;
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
      {day ? <LastDays streak={streak} day={day} /> : null}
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
      {day ? (
        <Button asChild variant="tint" className="self-start">
          <Link to={screenPath('review')}>{progressStudentText.week.review}</Link>
        </Button>
      ) : null}
      <p className="text-xs text-fg-muted">{text.deviceNote}</p>
    </Card>
  );
}

/** Los últimos siete días. Lleno es que ese día contó, y hoy lleva su borde aunque todavía no cuente */
function LastDays({ streak, day }: { streak: StreakState; day: string }) {
  const met = new Set(streak.closedDays.filter((row) => row.goalMet).map((row) => row.day));
  if (streak.todayMet) met.add(day);
  const days = Array.from({ length: 7 }, (_, index) => addDays(day, index - 6));
  return (
    <div
      role="img"
      aria-label={progressStudentText.week.label(days.filter((item) => met.has(item)).length)}
      className="grid max-w-80 grid-cols-7 gap-1"
    >
      {days.map((item) => (
        <span key={item} className="flex flex-col items-center gap-1 text-xs text-fg-muted">
          {weekday.format(new Date(`${item}T12:00:00Z`))}
          <span
            className={cn(
              'grid size-7 place-items-center rounded-full [&_svg]:size-4',
              met.has(item) ? 'bg-accent-soft text-accent' : 'bg-muted',
              item === day && 'ring-2 ring-accent',
            )}
          >
            {met.has(item) ? <Check /> : null}
          </span>
        </span>
      ))}
    </div>
  );
}
