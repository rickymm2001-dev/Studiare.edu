// Lo de los promotores en Pagos. Su saldo y su pago, los cortes de cada mes y, cada cosa en su cajón, de dónde llegó cada
// alumno, los créditos, el libro renglón por renglón y las compras sin comisión. El corte de cada mes lo arma solo el
// servidor el día 1, y al abrir esto se pone al corriente por si hiciera falta. Nunca se guardan cuentas bancarias, solo la
// referencia del pago
import { BookOpenText, CircleSlash, Coins, Waypoints, type LucideIcon } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useCloud } from '@/app/cloudState';
import { listPromoters } from '@/data/attribution/attribution';
import { commissionsApi, type CommissionsApi } from '@/data/admin/commissions/api';
import { COMMISSIONS_PAGE_SIZE } from '@/data/admin/commissions/commissionsApi';
import { formatMxn } from '@/data/admin/courses/money';
import { peopleApi } from '@/data/admin/people/api';
import type { PeopleApi } from '@/data/admin/people/peopleApi';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { boardsText } from '@/i18n/lanes/boards';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ResultTable } from '@/ui/components/result-table';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';
import { AttributionList } from './AttributionList';
import { monthLabel } from './commissionMonths';
import { CommissionLedger } from './commissions/CommissionLedger';
import { CreditBalances } from './commissions/CreditBalances';
import { CutDetail } from './commissions/CutDetail';
import { nameOf } from './commissions/promoterName';
import { PromotersTable } from './commissions/PromotersTable';
import { showDate } from './courseAdminDates';
import { ActionNote, FailureNotice, Pager } from './CourseAdminShared';
import { text, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { AccessList, AccessRow } from './payments/AccessList';
import { PaymentsSection } from './payments/PaymentsSection';
import { useAdminQuery } from './useAdminQuery';

const copy = text.commissions;
const attribution = referralsLaneText.admin;
const ledger = adminSettingsText.ledger;
const heading = boardsText.admin.panels.commissions;
const money = { align: 'right', className: 'align-middle whitespace-nowrap tabular-nums' } as const;

const STATUS_VARIANT = {
  draft: 'warning',
  closed: 'neutral',
  paid: 'success',
  abandoned: 'warning',
} as const;

export function CommissionsAdminScreen({
  api = commissionsApi,
  people = peopleApi,
}: {
  api?: CommissionsApi;
  people?: Pick<PeopleApi, 'savePromoter'>;
}) {
  // Los cortes se ponen al corriente una vez, antes de leer. Si falla se leen como están y lo demás sale igual
  const prepared = useRef<Promise<unknown> | null>(null);
  const prepare = () => (prepared.current ??= api.refreshCuts());
  const balances = useCourseAdminLoad(async () => {
    await prepare();
    return api.listBalances();
  }, 'balances');
  const cuts = useCourseAdminLoad(async () => {
    await prepare();
    return api.listCuts();
  }, 'cuts');
  // Cuántos alumnos trajo cada uno. Si esta lectura falla la tabla sale igual, sin ese dato
  const promoters = useAdminQuery(listPromoters, 'promoters');
  const students = new Map(
    promoters.state.status === 'ready'
      ? promoters.state.value.map((row) => [row.userId, row.students])
      : [],
  );
  const [selected, setSelected] = useState<{ cutId: string; promoterId: string | null } | null>(
    null,
  );
  const [skipPage, setSkipPage] = useState(0);
  const skipped = useCourseAdminLoad(() => api.listSkipped(skipPage), String(skipPage));
  const { note, setNote } = useActionNote();
  const recount = useRecount();
  const cloudState = useCloud((store) => store.state);
  const callerId = cloudState.status === 'linked' ? cloudState.identity.authId : null;

  const rows = balances.state.status === 'ready' ? balances.state.value : [];
  const months = cuts.state.status === 'ready' ? cuts.state.value : [];
  const selectedCut = months.find((cut) => cut.id === selected?.cutId) ?? null;

  return (
    <div className="flex flex-col gap-7">
      <PaymentsSection besideSwitch title={heading.title} hint={heading.hint}>
        <ActionNote note={note} />
        {balances.state.status === 'loading' ? <LoadingState /> : null}
        {balances.state.status === 'failed' ? (
          <FailureNotice failure={balances.state.failure} onRetry={balances.reload} />
        ) : null}
        {balances.state.status === 'ready' && rows.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.balancesEmpty}</p>
        ) : null}
        {rows.length > 0 ? (
          <PromotersTable
            rows={rows}
            students={students}
            callerId={callerId}
            pay={api.payBalance}
            saveRates={people.savePromoter}
            onOpenCut={(row) => {
              const [latest] = months;
              if (latest) {
                setNote(null);
                setSelected({ cutId: latest.id, promoterId: row.promoterId });
              } else {
                setNote({ kind: 'ok', text: copy.noCutYet });
              }
            }}
            onDone={(message) => {
              setNote({ kind: 'ok', text: message });
              balances.refresh();
              cuts.refresh();
              recount();
            }}
          />
        ) : null}
        {rows.length > 0 ? (
          <p className="m-0 max-w-prose text-sm text-fg-muted">{copy.balanceNote}</p>
        ) : null}
      </PaymentsSection>

      <PaymentsSection title={copy.cutsTitle} hint={copy.cutsHint}>
        {cuts.state.status === 'loading' ? <LoadingState /> : null}
        {cuts.state.status === 'failed' ? (
          <FailureNotice failure={cuts.state.failure} onRetry={cuts.reload} />
        ) : null}
        {cuts.state.status === 'ready' && months.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.cutsEmpty}</p>
        ) : null}
        {months.length > 0 ? (
          <ResultTable
            flat
            caption={copy.cutsTitle}
            rows={months}
            rowKey={(cut) => cut.id}
            columns={[
              {
                id: 'month',
                header: copy.colMonth,
                title: true,
                className: 'align-middle',
                cell: (cut) => monthLabel(cut.month),
              },
              {
                id: 'status',
                header: copy.colStatus,
                className: 'align-middle',
                cell: (cut) => (
                  <Badge variant={STATUS_VARIANT[cut.status]}>{copy.cutStatuses[cut.status]}</Badge>
                ),
              },
              {
                id: 'promoters',
                header: copy.colPromoters,
                ...money,
                cell: (cut) => cut.promoters,
              },
              {
                id: 'total',
                header: copy.colTotal,
                ...money,
                cell: (cut) => formatMxn(cut.payableMxn),
              },
              {
                id: 'paidTotal',
                header: copy.colPaidTotal,
                ...money,
                cell: (cut) => formatMxn(cut.paidMxn),
              },
              {
                id: 'actions',
                header: copy.colActions,
                actions: true,
                className: 'align-middle',
                cell: (cut) => (
                  <Button
                    variant="tint"
                    size="sm"
                    className="min-h-touch sm:min-h-9"
                    aria-label={copy.openFor(monthLabel(cut.month))}
                    onClick={() => {
                      setNote(null);
                      setSelected({ cutId: cut.id, promoterId: null });
                    }}
                  >
                    {copy.open}
                  </Button>
                ),
              },
            ]}
          />
        ) : null}
      </PaymentsSection>

      {selectedCut ? (
        <CutDetail
          api={api}
          cut={selectedCut}
          balances={rows}
          promoterId={selected?.promoterId ?? null}
          onClose={() => {
            setSelected(null);
          }}
        />
      ) : null}

      <AccessList label={text.payments.promotersMore}>
        <AccessDrawer
          icon={Waypoints}
          title={attribution.attributionTitle}
          hint={copy.attributionHint}
          size="wide"
        >
          <AttributionList
            promoters={promoters.state.status === 'ready' ? promoters.state.value : []}
          />
        </AccessDrawer>
        <AccessDrawer icon={Coins} title={copy.credits.title} hint={copy.credits.hint}>
          <CreditBalances api={api} />
        </AccessDrawer>
        <AccessDrawer icon={BookOpenText} title={ledger.title} hint={ledger.hint}>
          <CommissionLedger api={api} />
        </AccessDrawer>
        <AccessDrawer
          icon={CircleSlash}
          title={copy.skippedTitle}
          hint={copy.skippedHint}
          note={skipped.state.status === 'ready' ? copy.purchases(skipped.state.value.total) : null}
        >
          {skipped.state.status === 'loading' ? <LoadingState /> : null}
          {skipped.state.status === 'failed' ? (
            <FailureNotice failure={skipped.state.failure} onRetry={skipped.reload} />
          ) : null}
          {skipped.state.status === 'ready' && skipped.state.value.rows.length === 0 ? (
            <p className="text-sm text-fg-muted">{copy.skippedEmpty}</p>
          ) : null}
          {skipped.state.status === 'ready' && skipped.state.value.rows.length > 0 ? (
            <>
              <ul aria-label={copy.skippedTitle} className="flex flex-col gap-2">
                {skipped.state.value.rows.map((row) => (
                  <li
                    key={row.orderId}
                    className="flex flex-col gap-1 rounded-md border border-line p-3 text-sm"
                  >
                    <span className="font-semibold">
                      {copy.skippedReasons[row.reason] ?? row.reason}
                    </span>
                    <span className="text-fg-muted">
                      {showDate(row.createdAt)}. {nameOf(row)}
                    </span>
                  </li>
                ))}
              </ul>
              <Pager
                page={skipPage}
                total={skipped.state.value.total}
                pageSize={COMMISSIONS_PAGE_SIZE}
                onPage={setSkipPage}
              />
            </>
          ) : null}
        </AccessDrawer>
      </AccessList>
    </div>
  );
}

/** Un renglón de acceso con su cajón. Lo de adentro se arma hasta que se abre, así no se lee lo que nadie ha pedido */
function AccessDrawer({
  icon,
  title,
  hint,
  note,
  size = 'normal',
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  /** Cómo va. Sin el dato, el renglón lleva la pista */
  note?: string | null;
  size?: 'normal' | 'wide';
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AccessRow
        icon={icon}
        title={title}
        note={note ?? hint}
        onOpen={() => {
          setOpen(true);
        }}
      />
      <SideDrawer
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        title={title}
        hint={hint}
        icon={icon}
        size={size}
        closeLabel={text.payments.close}
      >
        <div className="flex flex-col gap-3">{children}</div>
      </SideDrawer>
    </>
  );
}
