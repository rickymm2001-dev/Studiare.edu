// Inicio de Administración. Arriba lo que espera a alguien, luego el dinero y las compras, los alumnos nuevos, lo más
// vendido, los videos y los errores, la gráfica de siempre y los accesos directos. Cada tarjeta lee por su lado, dice de
// qué periodo es y enlaza al apartado donde se resuelve
import {
  Activity,
  Bell,
  BellRing,
  Clapperboard,
  Clock,
  DollarSign,
  Trophy,
  UserPlus,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import type { SalesRange } from '@/data/admin/sales/types';
import {
  Figure,
  Headline,
  HomeCard,
  Muted,
  Rows,
  type HomeResult,
} from '@/features/shared/panels/HomeCard';
import { ShortcutsCard } from '@/features/shared/panels/ShortcutsCard';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { boardsText } from '@/i18n/lanes/boards';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Button } from '@/ui/components/button';
import { useCardNesting } from '@/ui/components/cardNesting';
import { CalibratingNote } from '@/ui/states/states';
import type { Attention } from '../attention';
import { BoardCard } from '../board/BoardCard';
import { InstructorSalesCard } from '../board/InstructorSalesCard';
import { SalesChartCard } from '../board/SalesChartCard';
import { CourseAlertsAdminScreen } from '../CourseAlertsAdminScreen';
import { formatDateTime } from '../format';
import { useAdminHome } from './homeContext';
import { ORDERS_MAX, readGlance, TOP_MIN_ORDERS } from './homeData';

const text = panelHomeText.admin;
const board = boardsText.admin;
const { paths } = panelsNav;
const alertKinds = panelsLaneText.courseAdmin.alerts.kinds;
/** Cuántos avisos caben en la tarjeta. Los demás están en su apartado */
const ALERTS_ON_CARD = 2;

/** Una lectura que truena se lee como sin conexión, para que la tarjeta lo diga y deje reintentar */
const safe = <T,>(reading: Promise<CourseAdminResult<T>>): Promise<CourseAdminResult<T>> =>
  reading.catch(() => ({ ok: false, reason: 'network' }) as const);

export function AdminHomeSection() {
  const { attention, lines, version, recount, sections, sales, readers } = useAdminHome();
  const visit = useCardNesting()?.visit ?? 0;
  const [range, setRange] = useState<SalesRange>('MAX');
  // Al regresar a Inicio se vuelve a leer, sin quitar lo que ya se veía
  return (
    <>
      <AttentionCard
        attention={attention}
        loadDeletions={readers.deletions}
        version={visit + version}
        onRetry={recount}
      />
      <HomeCard
        title={text.glance.title}
        period={text.glance.period}
        icon={DollarSign}
        link={{ to: paths.adminSales, label: text.glance.link }}
        load={() => readGlance(sales)}
        version={visit}
      >
        {(glance) => (
          <dl className="m-0 grid grid-cols-1 gap-4 min-[26rem]:grid-cols-3">
            <Figure label={text.glance.today} value={formatMxn(glance.todayMxn)} />
            <Figure label={text.glance.week} value={formatMxn(glance.weekMxn)} />
            <Figure label={text.glance.month} value={formatMxn(glance.monthMxn)} />
          </dl>
        )}
      </HomeCard>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <HomeCard
          title={text.pending.title}
          period={text.pending.period}
          icon={Clock}
          link={{ to: paths.adminSales, label: text.pending.link }}
          load={readers.pending}
          version={visit}
        >
          {(pending) =>
            pending.total === 0 ? (
              <Muted>{text.pending.empty}</Muted>
            ) : (
              <>
                <div>
                  <Headline>{text.pending.count(pending.total)}</Headline>
                  {pending.amountMxn === null ? null : (
                    <Muted>{text.pending.amount(formatMxn(pending.amountMxn))}</Muted>
                  )}
                </div>
                <Rows
                  label={text.pending.title}
                  rows={pending.latest.map((order) => ({
                    key: order.id,
                    name: text.pending.item(
                      order.title ?? text.pending.noTitle,
                      order.alias ?? text.pending.noName,
                    ),
                    value: formatMxn(order.chargedMxn),
                  }))}
                />
                {pending.total > pending.latest.length ? (
                  <Muted>{text.pending.more(pending.total - pending.latest.length)}</Muted>
                ) : null}
              </>
            )
          }
        </HomeCard>
        <HomeCard
          title={text.students.title}
          period={text.students.period}
          icon={UserPlus}
          link={{ to: paths.adminPeople, label: text.students.link }}
          load={readers.students}
          version={visit}
        >
          {(students) =>
            students.month === 0 ? (
              <>
                <Muted>{text.students.empty}</Muted>
                {students.migrated && students.migrated.month > 0 ? (
                  <Muted>{text.students.migrated(students.migrated.month)}</Muted>
                ) : null}
              </>
            ) : (
              <>
                <div>
                  <Headline>{text.students.month(students.month, students.monthMore)}</Headline>
                  <Muted>{text.students.week(students.week, students.weekMore)}</Muted>
                  {/* Las cuentas cargadas del sitio anterior no son alumnos nuevos. Sin el dato, se dice que pueden ir dentro */}
                  {students.migrated === undefined ? (
                    <Muted>{text.students.mayIncludeMigrated}</Muted>
                  ) : students.migrated.month > 0 ? (
                    <Muted>{text.students.migrated(students.migrated.month)}</Muted>
                  ) : null}
                </div>
                <Rows
                  label={text.students.latest}
                  rows={students.latest.map((student) => ({
                    key: student.id,
                    name: student.name ?? text.students.noName,
                    value: formatDateTime(student.createdAt),
                  }))}
                />
              </>
            )
          }
        </HomeCard>
        <HomeCard
          title={text.top.title}
          period={text.top.period}
          icon={Trophy}
          link={{ to: paths.adminCourses, label: text.top.link }}
          load={readers.top}
          version={visit}
        >
          {(top) =>
            top.orders === 0 ? (
              <Muted>{text.top.empty}</Muted>
            ) : top.orders < TOP_MIN_ORDERS ? (
              <CalibratingNote current={top.orders} target={TOP_MIN_ORDERS} unit={text.top.unit} />
            ) : (
              <>
                <Rows
                  label={text.top.title}
                  rows={top.rows.map((row) => ({
                    key: row.key,
                    name: row.title ?? text.top.other,
                    value: text.top.sold(row.orders),
                  }))}
                />
                {top.capped ? <Muted>{text.top.capped(ORDERS_MAX)}</Muted> : null}
              </>
            )
          }
        </HomeCard>
        <HomeCard
          title={text.videos.title}
          period={text.videos.period}
          icon={Clapperboard}
          link={{ to: paths.adminCourses, label: text.videos.link }}
          load={readers.videos}
          version={visit}
        >
          {(videos) =>
            videos.failed + videos.review + videos.processing === 0 ? (
              <Muted>{text.videos.empty}</Muted>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {videos.failed > 0 ? (
                  <li className="font-semibold text-danger">{text.videos.failed(videos.failed)}</li>
                ) : null}
                {videos.review > 0 ? (
                  <li className="font-semibold text-warning">
                    {text.videos.review(videos.review)}
                  </li>
                ) : null}
                {videos.processing > 0 ? (
                  <li>{text.videos.processing(videos.processing)}</li>
                ) : null}
              </ul>
            )
          }
        </HomeCard>
        <HomeCard
          title={text.errors.title}
          period={text.errors.period}
          icon={Activity}
          link={{ to: paths.adminSite, label: text.errors.link }}
          load={readers.errors}
          version={visit}
        >
          {(errors) =>
            errors.kinds === 0 ? (
              <Muted>{text.errors.empty}</Muted>
            ) : (
              <div>
                <Headline>{text.errors.times(errors.times, errors.more)}</Headline>
                <Muted>{text.errors.kinds(errors.kinds)}</Muted>
                {errors.lastSeen ? (
                  <Muted>{text.errors.last(formatDateTime(errors.lastSeen))}</Muted>
                ) : null}
              </div>
            )
          }
        </HomeCard>
        <AlertsCard attention={attention} version={visit + version} />
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,638fr)_minmax(0,556fr)]">
        <SalesChartCard
          range={range}
          onRange={setRange}
          load={(wanted) => safe(sales.series(wanted))}
        />
        <InstructorSalesCard
          range={range}
          pending={attention?.approvals ?? 0}
          load={(wanted) => safe(sales.byInstructor(wanted))}
          loadSplit={(wanted) => safe(sales.royaltySplit(wanted))}
        />
      </div>
      <ShortcutsCard
        title={text.shortcuts.title}
        period={text.shortcuts.period}
        base={paths.admin}
        sections={sections}
        lines={lines}
      />
    </>
  );
}

function AlertsCard({ attention, version }: { attention: Attention | null; version: number }) {
  const id = useId();
  const copy = adminBoardText.alerts;
  const alerts = attention?.alerts ?? 0;
  const line = alerts > 0 ? copy.toReview(alerts) : attention?.incomplete ? null : copy.none;
  return (
    <BoardCard
      id={id}
      title={copy.title}
      icon={<Bell strokeWidth={2} />}
      line={attention === null ? null : line}
      lineTone={alerts > 0 ? 'warning' : 'muted'}
    >
      <div className="mt-4 flex-1">
        <CourseAlertsAdminScreen limit={ALERTS_ON_CARD} version={version} />
      </div>
      <Link
        to={paths.adminAlerts}
        className="mt-3 inline-flex min-h-touch items-center self-start text-sm font-semibold text-primary-ink underline underline-offset-4"
      >
        {copy.openAll}
      </Link>
    </BoardCard>
  );
}

/** Lee al montar y cada vez que cambia version. null mientras llega la primera */
function useReading<T>(load: () => Promise<HomeResult<T>>, version: number): HomeResult<T> | null {
  const [result, setResult] = useState<HomeResult<T> | null>(null);
  useEffect(() => {
    let stopped = false;
    void load()
      .catch((): HomeResult<T> => ({ ok: false }))
      .then((value) => {
        if (!stopped) setResult(value);
      });
    return () => {
      stopped = true;
    };
  }, [load, version]);
  return result;
}

/** Lo que espera a alguien. Cada cosa abre el apartado donde se resuelve */
function AttentionCard({
  attention,
  loadDeletions,
  version,
  onRetry,
}: {
  attention: Attention | null;
  loadDeletions: () => Promise<HomeResult<number>>;
  /** Cambia para volver a leer las solicitudes, igual que en las demás tarjetas */
  version: number;
  onRetry: () => void;
}) {
  const id = useId();
  const deletions = useReading(loadDeletions, version);
  const counted = attention !== null && deletions !== null;
  // Sin la función en el servidor no falta revisar nada
  const incomplete =
    attention?.incomplete === true ||
    (deletions !== null && !deletions.ok && deletions.missing !== true);
  const items = counted
    ? [
        { n: attention.approvals, label: board.approvals, to: paths.adminCourses },
        { n: deletions.ok ? deletions.value : 0, label: board.deletions, to: paths.adminCourses },
        { n: attention.profiles, label: board.profiles, to: paths.adminPeople },
        { n: attention.refunds, label: board.refunds, to: paths.adminSales },
        { n: attention.charges, label: board.charges, to: paths.adminSales },
        { n: attention.invoices, label: board.invoices, to: paths.adminSales },
        { n: attention.emails, label: board.emails, to: paths.adminSettings },
        {
          n: attention.alerts,
          // Con uno solo dice cuál es, para saber si corre prisa sin abrirlo
          label: (n: number) => alertKinds[attention.alertKind ?? ''] ?? board.alerts(n),
          to: paths.adminAlerts,
        },
      ].filter((item) => item.n > 0)
    : [];
  return (
    <BoardCard
      id={id}
      title={text.attention.title}
      icon={<BellRing strokeWidth={2} />}
      line={panelHomeText.now}
    >
      <div
        role="status"
        className="mt-3 flex min-h-touch flex-wrap items-center gap-x-4 gap-y-2 text-fg-muted"
      >
        {!counted ? (
          board.counting
        ) : items.length > 0 ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {items.map((item) => (
              <li key={item.label(item.n)}>
                <Link
                  to={item.to}
                  className="inline-flex min-h-touch items-center rounded-full bg-warning-soft px-4 text-sm font-bold text-warning hover:underline"
                >
                  {item.label(item.n)}
                </Link>
              </li>
            ))}
          </ul>
        ) : incomplete ? null : (
          board.nothing
        )}
        {counted && incomplete ? (
          <>
            <span>{board.incomplete}</span>
            <Button variant="secondary" size="sm" onClick={onRetry}>
              {board.checkAgain}
            </Button>
          </>
        ) : null}
      </div>
    </BoardCard>
  );
}
