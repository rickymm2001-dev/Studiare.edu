// El siguiente evento del alumno, en pastel plano. Si alguno de sus cursos tiene sesión en vivo va esa, porque trae el
// enlace para entrar, y si no, la próxima fecha que anotó. Sin ninguno de los dos no pinta nada
import { CalendarDays } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import { LiveSessionCard } from '@/features/support/LiveSessionCard';
import { homeStudentLaneText } from '@/i18n/lanes/homeStudent';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import type { HomeDate } from './boardModel';
import { longWeekday } from './dayFormat';
import { DayTile } from './DayTile';

const text = homeStudentLaneText;

export function NextEventCard({
  live,
  date,
  now,
  className,
}: {
  live: MySubjectSupport | null;
  date: HomeDate | null;
  now: Date;
  className?: string;
}) {
  const id = useId();
  if (live) return <LiveSessionCard support={live} now={now} className={className} />;
  if (!date) return null;
  return (
    <Card tone="soft" aria-labelledby={id} className={className}>
      <div className="flex items-start gap-4">
        <DayTile
          day={date.day}
          top="month"
          className="size-14 rounded-lg bg-surface text-heading"
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="m-0 text-sm font-semibold text-fg-muted">{text.event.label}</p>
          <h2 id={id} className="m-0 text-xl font-bold text-heading">
            {date.title}
          </h2>
          <p className="m-0 text-base font-semibold">
            {text.dates.withTime(
              text.dates.withWeekday(longWeekday(date.day), text.dates.days(date.days)),
              date.time,
            )}
          </p>
          {date.note ? <p className="m-0 text-sm break-words text-fg-muted">{date.note}</p> : null}
        </div>
      </div>
      <Button asChild size="sm" variant="light" className="mt-4 min-h-touch lg:min-h-9">
        <Link to={screenPath('calendar')}>
          <CalendarDays aria-hidden />
          {text.event.seeCalendar}
        </Link>
      </Button>
    </Card>
  );
}
