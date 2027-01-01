// Cómo vas de pregrado. En computadora va todo a la vista, los días seguidos y el avance a la izquierda, la carga que
// viene a la derecha y el mapa de actividad abajo. En angosto son dos pestañas, como en la maqueta de interiores, para no
// bajar tres pantallas
import { BookOpenCheck, Clock } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import type { Card as StudyCard, Deck } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import type { DayReasons, StudySignals } from '@/engines/streak';
import { studyDayOf } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { progressStudentText } from '@/i18n/lanes/progressStudent';
import { Card, CardTitle } from '@/ui/components/card';
import { SkeletonRows } from '@/ui/components/skeleton';
import { StatCell, StatPanel } from '@/ui/components/stat-panel';
import { Tabs } from '@/ui/components/tabs';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import type { Snapshot } from '../home/snapshot';
import type { ReadySession } from '../shared/RequireSession';
import { CourseRings } from './CourseRings';
import { FutureLoadSection } from './FutureLoadSection';
import { StudyStreakCard } from './StudyStreakCard';

const text = progressStudentText;

// El mapa de actividad, que antes estaba en Inicio
const HeatmapWidget = lazy(() =>
  import('../home/widgets/HeatmapWidget').then((module) => ({ default: module.HeatmapWidget })),
);

export function StudentProgress({
  session,
  events,
  content,
  snapshot,
  today,
  studyDays,
  totals,
}: {
  session: ReadySession;
  events: readonly AppEvent[];
  content: { decks: readonly Deck[]; cards: readonly StudyCard[] };
  snapshot: Snapshot;
  today: DayReasons;
  studyDays: Readonly<Record<string, StudySignals>>;
  totals: { cards: number; minutes: number };
}) {
  const [tab, setTab] = useState<'days' | 'load'>('days');
  const desktop = useMediaQuery(DESKTOP_QUERY);
  // Los seis meses no caben en un teléfono. Ahí van tres, enteros y sin deslizar
  const wide = useMediaQuery('(min-width: 40rem)');
  const { user } = session;

  const stats = (
    <StatPanel label={t.progress.statsLabel}>
      <StatCell
        phoneIcon={false}
        icon={<BookOpenCheck />}
        label={text.totals.cards}
        value={totals.cards.toLocaleString('es-MX')}
      />
      <StatCell
        phoneIcon={false}
        icon={<Clock />}
        label={text.totals.minutes}
        value={totals.minutes.toLocaleString('es-MX')}
      />
    </StatPanel>
  );
  const streak = <StudyStreakCard streak={snapshot.streak} day={snapshot.today} today={today} />;
  // La gráfica entera es este renglón. Para quitarla basta con borrarlo
  const load = (
    <FutureLoadSection session={session} events={events} content={content} chart="lines" />
  );
  const activity = (
    <Card aria-labelledby="progreso-actividad">
      <Suspense fallback={<SkeletonRows label={text.activity.loading} rows={4} />}>
        <HeatmapWidget
          snapshot={snapshot}
          since={studyDayOf(new Date(user.createdAt), user.timeZone)}
          studyDays={studyDays}
          settings={{ range: wide ? 180 : 90, metric: 'cards' }}
          summaryAtEnd
          fluid
          capped
          header={
            <CardTitle id="progreso-actividad" className="m-0">
              {wide ? text.activity.title : text.activity.phoneTitle}
            </CardTitle>
          }
          detailLink={
            <Link
              to={screenPath('calendar')}
              className="font-medium text-primary-ink underline underline-offset-2"
            >
              {t.calendar.heatmapLink}
            </Link>
          }
        />
      </Suspense>
    </Card>
  );

  if (!desktop) {
    return (
      <>
        {stats}
        <Tabs
          label={text.tabs.label}
          value={tab}
          onChange={setTab}
          tabs={[
            {
              id: 'days',
              label: text.tabs.days,
              panel: (
                <div className="flex min-w-0 flex-col gap-4">
                  {streak}
                  <CourseRings />
                  {activity}
                </div>
              ),
            },
            { id: 'load', label: text.tabs.load, panel: load },
          ]}
        />
      </>
    );
  }
  return (
    <>
      <div className="grid min-w-0 grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start gap-4 xl:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {streak}
          <CourseRings />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {stats}
          {load}
        </div>
      </div>
      {activity}
    </>
  );
}
