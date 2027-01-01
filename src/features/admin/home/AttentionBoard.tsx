// Por atender, lo que espera a alguien, por zonas. Cada renglón dice cuánto es y abre el apartado donde se resuelve. Una
// zona sin nada no sale
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { formatMxn } from '@/data/admin/courses/money';
import type { HomeResult } from '@/features/shared/panels/HomeCard';
import type { PanelStatus } from '@/features/shared/panels/panelStatus';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { boardsText } from '@/i18n/lanes/boards';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import type { Attention } from '../attention';
import { withQueuePlace } from '../courses/queueAddress';
import { HomeBlock } from './HomeBlock';
import { hasFailed } from './homeReading';

const text = adminBoardText.home.attention;
const board = boardsText.admin;
const { paths, adminPanels } = panelsNav;
const alertKinds = panelsLaneText.courseAdmin.alerts.kinds;

type Lines = Readonly<Record<string, PanelStatus | null>>;
interface Item {
  label: string;
  to: string;
  amount?: number | undefined;
}

/** La cola Por aprobar con solo las solicitudes para eliminar cursos */
const DELETIONS_PATH = `${paths.adminCourses}?${withQueuePlace(new URLSearchParams(), { filter: 'deletions' }).toString()}`;

/** Lo que se les debe a los promotores. Sin nada que pagar no espera a nadie */
function promotersDue(lines: Lines): string | null {
  const status = lines[adminPanels.commissions]?.status;
  return status && status !== board.status.nothingToPay && status !== board.status.noPromoters
    ? status
    : null;
}

/** Los avisos por su nombre, los iguales juntos. Uno que no se conoce, o los que no caben, se cuentan */
function alertItems({ alerts, alertKinds: kinds = [] }: Attention): Item[] {
  const named = new Map<string, number>();
  for (const kind of kinds) {
    const name = alertKinds[kind];
    if (name) named.set(name, (named.get(name) ?? 0) + 1);
  }
  const rest = alerts - [...named.values()].reduce((sum, n) => sum + n, 0);
  return [
    ...[...named].map(([name, n]) => ({
      label: n > 1 ? text.repeated(name, n) : name,
      to: paths.adminAlerts,
    })),
    ...(rest > 0
      ? [
          {
            label: named.size > 0 ? text.moreAlerts(rest) : board.alerts(rest),
            to: paths.adminAlerts,
          },
        ]
      : []),
  ];
}

const counted = (n: number, label: (n: number) => string, to: string, amount?: number): Item[] =>
  n > 0 ? [{ label: label(n), to, amount }] : [];

function zonesOf(
  attention: Attention,
  deletions: number,
  lines: Lines,
  priced: PanelStatus | null | undefined,
) {
  const toPay = attention.refundsToPay ?? 0;
  const { amounts } = attention;
  const prices = priced?.alert ? priced.status : null;
  const promoters = promotersDue(lines);
  return [
    {
      title: text.zones.sales,
      n: attention.refunds + attention.charges + attention.invoices + (promoters ? 1 : 0),
      items: [
        ...counted(
          attention.refunds - toPay,
          text.refundsToResolve,
          paths.adminSales,
          amounts?.refundsToResolve,
        ),
        ...counted(toPay, text.refundsToPay, paths.adminSales, amounts?.refundsToPay),
        ...counted(attention.charges, board.charges, paths.adminSales, amounts?.charges),
        ...counted(attention.invoices, board.invoices, paths.adminInvoices),
        ...(promoters ? [{ label: promoters, to: paths.adminPromoters }] : []),
      ],
    },
    {
      title: text.zones.courses,
      n: attention.approvals + deletions + (prices ? 1 : 0),
      items: [
        ...counted(attention.approvals, board.approvals, paths.adminApprovals),
        ...counted(deletions, board.deletions, DELETIONS_PATH),
        ...(prices ? [{ label: prices, to: paths.adminCourses }] : []),
      ],
    },
    {
      title: text.zones.people,
      n: attention.profiles + (attention.alumniReviews ?? 0),
      items: [
        ...counted(attention.profiles, board.profiles, paths.adminPeople),
        ...counted(
          attention.alumniReviews ?? 0,
          text.alumniReviews,
          `${paths.admin}/${adminPanels.alumni}`,
        ),
      ],
    },
    {
      title: text.zones.system,
      n: attention.alerts + attention.emails,
      items: [
        ...alertItems(attention),
        ...counted(attention.emails, board.emails, paths.adminSettings),
      ],
    },
  ].filter((zone) => zone.items.length > 0);
}

export function AttentionBoard({
  attention,
  deletions,
  prices,
  lines,
  onRetry,
}: {
  attention: Attention | null;
  /** Las solicitudes para eliminar cursos, que se leen aparte */
  deletions: HomeResult<number> | null;
  /** Cómo van los precios de los cursos, sin las clases por aprobar, que ya van en su renglón */
  prices: PanelStatus | null | undefined;
  lines: Lines;
  onRetry: () => void;
}) {
  // Los precios que faltan y las comisiones por pagar llegan aparte. Sin dato siguen en camino y null es que no se pudo
  const apart = [prices, lines[adminPanels.commissions]];
  const ready =
    attention !== null && deletions !== null && apart.every((line) => line !== undefined);
  const incomplete = attention?.incomplete === true || hasFailed(deletions) || apart.includes(null);
  // Lo que ya llegó se ve sin esperar a lo demás
  const zones = attention
    ? zonesOf(attention, deletions?.ok === true ? deletions.value : 0, lines, prices)
    : [];
  return (
    <HomeBlock title={panelHomeText.admin.attention.title}>
      <div role="status" className="flex flex-col gap-3 text-base text-fg-muted">
        {zones.length > 0 ? (
          <div
            className={cn(
              'grid gap-x-6 gap-y-4',
              // Las cuatro van de dos en dos mientras no quepan en un renglón, para que ninguna quede sola abajo
              zones.length === 4
                ? 'sm:grid-cols-2 @4xl:grid-cols-4'
                : 'sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]',
            )}
          >
            {zones.map((zone) => (
              <div key={zone.title} className="min-w-0">
                <h3 className="m-0 flex items-center gap-2 border-b border-line pb-2 text-base font-semibold text-fg">
                  {zone.title}
                  <span
                    aria-hidden
                    className="rounded-full bg-warning-soft px-2 text-sm font-bold text-warning tabular-nums"
                  >
                    {zone.n}
                  </span>
                </h3>
                <ul className="m-0 list-none divide-y divide-line p-0">
                  {zone.items.map((item) => (
                    <li key={item.label}>
                      <Link
                        to={item.to}
                        className="group flex min-h-10 items-center gap-2 py-1.5 text-fg pointer-coarse:min-h-touch"
                      >
                        <span className="min-w-0 flex-1 break-words group-hover:underline">
                          {item.label}
                        </span>
                        {item.amount === undefined ? null : (
                          <>
                            {' '}
                            <span className="shrink-0 text-sm font-semibold tabular-nums">
                              {formatMxn(item.amount)}
                            </span>
                          </>
                        )}
                        <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : null}
        {!ready ? <p className="m-0">{board.counting}</p> : null}
        {ready && zones.length === 0 && !incomplete ? <p className="m-0">{board.nothing}</p> : null}
        {ready && incomplete ? (
          <div className="flex flex-wrap items-center gap-3">
            <span>{board.incomplete}</span>
            <Button
              variant="secondary"
              size="sm"
              className="pointer-coarse:min-h-touch"
              onClick={onRetry}
            >
              {board.checkAgain}
            </Button>
          </div>
        ) : null}
      </div>
    </HomeBlock>
  );
}
