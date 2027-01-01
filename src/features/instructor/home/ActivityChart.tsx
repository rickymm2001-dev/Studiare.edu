// La actividad por semana de los alumnos. Resumen la lee y solo la monta si la base ya tiene instr_weekly_activity. Una medida a la vez, porque alumnos y productos no se comparan en el mismo eje. active en null no es un
// cero, es que todavía no llega al mínimo de alumnos distintos
import { useState } from 'react';
import { Muted } from '@/features/shared/panels/HomeCard';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { SeriesLines } from '@/ui/charts/series-lines';
import { SegmentedControl } from '@/ui/components/segmented';
import { activityPoints, type Measure } from './activity';
import type { WeeklyActivity } from './homeData';
import { SummaryCard } from './SummaryCard';
import type { Reading } from './useReading';

const text = panelHomeText.instructor.activity;

export function ActivityChart({
  reading,
  className,
}: {
  reading: Reading<WeeklyActivity>;
  className?: string;
}) {
  const [chosen, setChosen] = useState<Measure>('active');
  return (
    <SummaryCard
      title={text.title}
      note={chosen === 'active' ? text.period : text.ordersPeriod}
      reading={reading}
      {...(className ? { className } : {})}
      controls={
        reading.state.status === 'ready' ? (
          <SegmentedControl
            label={text.measures}
            value={chosen}
            onChange={setChosen}
            itemClassName="max-lg:min-h-touch"
            options={[
              { value: 'active', label: text.active },
              { value: 'orders', label: text.orders },
            ]}
          />
        ) : undefined
      }
    >
      {({ weeks, calibrating, minStudents }) =>
        chosen === 'active' && calibrating ? (
          <Muted>{text.calibrating(minStudents)}</Muted>
        ) : (
          <SeriesLines
            points={activityPoints(weeks, chosen)}
            names={[text[chosen]]}
            caption={`${text.title}. ${text[chosen]}`}
            value={chosen === 'active' ? text.activeValue : text.ordersValue}
            tick={(value) => value.toLocaleString('es-MX')}
            whole
            empty={text.empty}
          />
        )
      }
    </SummaryCard>
  );
}
