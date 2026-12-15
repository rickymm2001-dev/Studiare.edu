// Los promotores con sus dos comisiones, lo que llevan ganado y lo que se les debe. Las comisiones se cambian con un clic y
// solo cuentan para compras nuevas. El pago se registra por todo el saldo, con la referencia de la transferencia que el admin
// ya hizo en su banco. Los porcentajes y los montos viven en la base, aquí solo se muestran
import { useState } from 'react';
import type { CommissionsApi } from '@/data/admin/commissions/api';
import type { PromoterBalance } from '@/data/admin/commissions/commissionsApi';
import { formatMxn } from '@/data/admin/courses/money';
import type { PeopleApi } from '@/data/admin/people/peopleApi';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { cn } from '@/ui/cn';
import { TextField } from '@/ui/components/field';
import { ResultTable } from '@/ui/components/result-table';
import { ConfirmPanel } from '../CourseAdminShared';
import { failureOf, failureText, text } from '../courseAdminState';
import { failureText as peopleFailureText } from '../people/failureText';
import { checkRates } from '../people/promoterRates';
import { RowAction, RowActions } from '../RowAction';
import { statusTone } from '../tableStyles';
import { nameOf } from './promoterName';

const copy = text.commissions;
const pct = referralsLaneText.admin.pct;

type Level = 'direct' | 'second';
type Open =
  { promoterId: string; kind: 'pay' } | { promoterId: string; kind: 'rates'; level: Level };

export function PromotersTable({
  rows,
  students,
  callerId,
  pay,
  saveRates,
  onOpenCut,
  onDone,
  onProblem,
}: {
  rows: readonly PromoterBalance[];
  /** Cuántos alumnos trajo cada uno. Sin el dato la columna queda vacía */
  students: ReadonlyMap<string, number>;
  callerId: string | null;
  pay: CommissionsApi['payBalance'];
  saveRates: PeopleApi['savePromoter'];
  onOpenCut: (row: PromoterBalance) => void;
  onDone: (message: string) => void;
  onProblem: (message: string) => void;
}) {
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => {
    setOpen(null);
  };
  const done = (message: string) => {
    setOpen(null);
    onDone(message);
  };

  const startPay = (row: PromoterBalance) => {
    // El servidor no deja que un admin registre su propio pago
    if (row.promoterId === callerId) onProblem(copy.ownPayment);
    else if (row.balanceMxn <= 0) onProblem(copy.nothingOwed(nameOf(row)));
    else setOpen({ promoterId: row.promoterId, kind: 'pay' });
  };

  const rate = (row: PromoterBalance, level: Level) => {
    const value = pct(level === 'direct' ? row.directPct : row.secondPct);
    // De baja o uno mismo, solo se lee
    if (!row.active || row.promoterId === callerId) return value;
    return (
      <RowAction
        aria-label={copy.changeRate[level](nameOf(row), value)}
        title={copy.changeRateHint}
        className="font-normal text-fg underline decoration-dotted underline-offset-4 hover:text-primary-ink"
        onClick={() => {
          setOpen({ promoterId: row.promoterId, kind: 'rates', level });
        }}
      >
        {value}
      </RowAction>
    );
  };

  return (
    <ResultTable
      caption={copy.balancesTitle}
      rows={rows}
      rowKey={(row) => row.promoterId}
      detail={(row) => {
        if (open?.promoterId !== row.promoterId) return null;
        return open.kind === 'pay' ? (
          <PayPanel row={row} pay={pay} onDone={done} onCancel={close} />
        ) : (
          <RatesPanel
            key={open.level}
            row={row}
            level={open.level}
            saveRates={saveRates}
            onDone={done}
            onCancel={close}
          />
        );
      }}
      columns={[
        {
          id: 'promoter',
          header: copy.colPromoter,
          title: true,
          cell: (row) => (
            <>
              <span className="font-semibold">{nameOf(row)}</span>
              <span className="block font-normal break-all text-fg-muted">{row.email}</span>
            </>
          ),
        },
        {
          id: 'status',
          header: copy.colStatus,
          cell: (row) => (
            <span className={row.active ? statusTone.ok : statusTone.off}>
              {row.active ? copy.active : copy.inactive}
            </span>
          ),
        },
        { id: 'direct', header: copy.colDirect, cell: (row) => rate(row, 'direct') },
        { id: 'second', header: copy.colSecond, cell: (row) => rate(row, 'second') },
        {
          id: 'students',
          header: referralsLaneText.admin.columns.students,
          cell: (row) => students.get(row.promoterId)?.toLocaleString('es-MX') ?? '',
        },
        { id: 'available', header: copy.colAvailable, cell: (row) => formatMxn(row.availableMxn) },
        { id: 'pending', header: copy.colPending, cell: (row) => formatMxn(row.pendingMxn) },
        { id: 'paid', header: copy.colPaid, cell: (row) => formatMxn(row.paidMxn) },
        {
          id: 'balance',
          header: copy.colBalance,
          cell: (row) => (
            <span className={cn('font-semibold', row.balanceMxn < 0 && statusTone.bad)}>
              {formatMxn(row.balanceMxn)}
            </span>
          ),
        },
        {
          id: 'actions',
          header: copy.colActions,
          actions: true,
          cell: (row) => (
            <RowActions stacked>
              <RowAction
                aria-label={copy.openCutOf(nameOf(row))}
                onClick={() => {
                  onOpenCut(row);
                }}
              >
                {copy.open}
              </RowAction>
              <RowAction
                aria-label={copy.payFor(nameOf(row))}
                onClick={() => {
                  startPay(row);
                }}
              >
                {copy.payButton}
              </RowAction>
            </RowActions>
          ),
        },
      ]}
    />
  );
}

function PayPanel({
  row,
  pay,
  onDone,
  onCancel,
}: {
  row: PromoterBalance;
  pay: CommissionsApi['payBalance'];
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    if (reference.trim() === '') {
      setError(copy.referenceRequired);
      return;
    }
    setBusy(true);
    setError(null);
    // Va el monto que se ve aquí. Si el saldo cambió en lo que hacías la transferencia, la base no registra nada y lo dice
    const result = await pay(row.promoterId, reference.trim(), row.balanceMxn);
    setBusy(false);
    if (result.ok) onDone(copy.paid);
    else setError(failureText(failureOf(result)));
  };
  return (
    <ConfirmPanel
      tone="primary"
      title={copy.payTitle}
      body={copy.payBody(nameOf(row), formatMxn(row.balanceMxn))}
      confirmLabel={copy.payConfirm}
      busy={busy}
      error={error}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
    >
      <TextField
        className="max-w-md"
        label={copy.referenceLabel}
        hint={copy.referenceHint}
        value={reference}
        maxLength={120}
        autoComplete="off"
        onChange={(event) => {
          setReference(event.target.value);
        }}
      />
    </ConfirmPanel>
  );
}

function RatesPanel({
  row,
  level,
  saveRates,
  onDone,
  onCancel,
}: {
  row: PromoterBalance;
  /** La comisión que se tocó. Las dos se editan juntas porque la segunda no puede pasar de la primera */
  level: Level;
  saveRates: PeopleApi['savePromoter'];
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [direct, setDirect] = useState(String(row.directPct));
  const [second, setSecond] = useState(String(row.secondPct));
  const [errors, setErrors] = useState<Record<Level, string | null>>({
    direct: null,
    second: null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const check = checkRates(direct, second, {
      kind: 'edit',
      directPct: row.directPct,
      secondPct: row.secondPct,
    });
    setErrors({ direct: check.directError, second: check.secondError });
    if (check.directError !== null || check.secondError !== null) return;
    setBusy(true);
    setError(null);
    const result = await saveRates(row.promoterId, {
      directPct: check.direct,
      secondPct: check.second,
      note: null,
    });
    setBusy(false);
    if (result.ok) onDone(copy.ratesSaved(nameOf(row)));
    else setError(peopleFailureText(result.reason));
  };
  const fields = [
    { id: 'direct', label: copy.colDirect, value: direct, set: setDirect },
    { id: 'second', label: copy.colSecond, value: second, set: setSecond },
  ] as const;
  // La que se tocó va primero, así es la primera que se edita
  const ordered = level === 'direct' ? fields : [fields[1], fields[0]];
  return (
    <ConfirmPanel
      tone="primary"
      title={copy.ratesTitle(nameOf(row))}
      body={copy.ratesBody}
      confirmLabel={copy.ratesSave}
      busy={busy}
      error={error}
      onConfirm={() => void save()}
      onCancel={onCancel}
    >
      <div className="flex flex-wrap gap-4">
        {ordered.map((field) => (
          <TextField
            key={field.id}
            className="w-56"
            label={field.label}
            hint={copy.ratesUnit}
            error={errors[field.id]}
            value={field.value}
            inputMode="decimal"
            autoComplete="off"
            onChange={(event) => {
              field.set(event.target.value);
            }}
          />
        ))}
      </div>
    </ConfirmPanel>
  );
}
