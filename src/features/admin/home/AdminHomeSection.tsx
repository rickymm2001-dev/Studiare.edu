// Inicio de Administración. Arriba lo que espera a alguien, luego la gráfica de ventas en media pantalla con las cifras al
// lado, las ventas por instructor y un renglón con lo demás. En el teléfono los ingresos van antes que la gráfica. Cada parte lee por su lado, así que una que falla no se lleva
// a las otras
import { useCallback, useState } from 'react';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import type { SalesRange } from '@/data/admin/sales/types';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { useCardNesting } from '@/ui/components/cardNesting';
import { InstructorSalesCard } from '../board/InstructorSalesCard';
import { SalesChartCard } from '../board/SalesChartCard';
import { AttentionBoard } from './AttentionBoard';
import { FigureTiles, IncomeStrip, TopSellersCard } from './HomeFigures';
import { useAdminHome } from './homeContext';
import { readGlance } from './homeData';
import { useReading } from './homeReading';
import { RestLine } from './RestLine';

/** Una lectura que truena se lee como sin conexión, para que la tarjeta lo diga y deje reintentar */
const safe = <T,>(reading: Promise<CourseAdminResult<T>>): Promise<CourseAdminResult<T>> =>
  reading.catch(() => ({ ok: false, reason: 'network' }) as const);

export function AdminHomeSection() {
  const { attention, lines, prices, version, recount, sales, readers } = useAdminHome();
  // Al regresar a Inicio se vuelve a leer, sin quitar lo que ya se veía
  const visit = useCardNesting()?.visit ?? 0;
  const [range, setRange] = useState<SalesRange>('1M');
  const readIncome = useCallback(() => readGlance(sales), [sales]);
  const glance = useReading(readIncome, visit);
  const pending = useReading(readers.pending, visit);
  const students = useReading(readers.students, visit);
  const top = useReading(readers.top, visit);
  const videos = useReading(readers.videos, visit);
  const errors = useReading(readers.errors, visit);
  const deletions = useReading(readers.deletions, visit + version);
  return (
    <div className="@container flex min-w-0 flex-col gap-4">
      <AttentionBoard
        attention={attention}
        deletions={deletions.result}
        prices={prices}
        lines={lines}
        onRetry={recount}
      />
      <div className="grid gap-4 @2xl:grid-cols-2 @2xl:grid-rows-[auto_auto_1fr]">
        <IncomeStrip glance={glance} className="@2xl:col-start-2 @2xl:row-start-2" />
        {/* El alto sigue al ancho de su mitad, para que quede cuadrada */}
        <SalesChartCard
          range={range}
          onRange={setRange}
          load={(wanted) => safe(sales.series(wanted))}
          className="min-h-112 @2xl:col-start-1 @2xl:row-span-3 @2xl:row-start-1 @4xl:min-h-[clamp(28rem,49cqw,38rem)]"
        />
        <FigureTiles attention={attention} students={students} top={top} pending={pending} />
        <TopSellersCard top={top} />
      </div>
      <InstructorSalesCard
        range={range}
        load={(wanted) => safe(sales.byInstructor(wanted))}
        loadSplit={(wanted) => safe(sales.royaltySplit(wanted))}
      />
      <RestLine videos={videos} errors={errors} waitlist={lines[panelsNav.adminPanels.waitlist]} />
    </div>
  );
}
