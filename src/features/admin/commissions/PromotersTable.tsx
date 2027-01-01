// Los promotores, lo que llevan ganado y lo que se les debe. Al abrir un renglón salen sus dos comisiones y sus alumnos. Las
// comisiones se cambian desde ahí, en un cajón, y solo cuentan para compras nuevas. El pago se registra por todo el saldo, con la referencia de la transferencia que el admin
// ya hizo en su banco. Los porcentajes y los montos viven en la base, aquí solo se muestran
import { Banknote, Percent } from 'lucide-react';
import { useState } from 'react';
import type { CommissionsApi } from '@/data/admin/commissions/api';
import type { PromoterBalance } from '@/data/admin/commissions/commissionsApi';
import { formatMxn } from '@/data/admin/courses/money';
import type { PeopleApi } from '@/data/admin/people/peopleApi';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { cn } from '@/ui/cn';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { ResultTable } from '@/ui/components/result-table';
import { SideDrawer } from '@/ui/components/side-drawer';
import { failureOf, failureText, text } from '../courseAdminState';
import { failureText as peopleFailureText } from '../people/failureText';
import { RowToggle } from '../payments/RowToggle';
import { useOpenRows } from '../payments/useOpenRows';
import { checkRates } from '../people/promoterRates';
import { RowAction } from '../RowAction';
import { statusTone } from '../tableStyles';
import { nameOf } from './promoterName';

const copy = text.commissions;
const pct = referralsLaneText.admin.pct;

type Level = 'direct' | 'second';

const money = { align: 'right', className: 'align-middle whitespace-nowrap tabular-nums' } as const;

export function PromotersTable({
  rows,
  students,
  callerId,
  pay,
  saveRates,
  onOpenCut,
  onDone,
}: {
  rows: readonly PromoterBalance[];
  /** Cuántos alumnos trajo cada uno. Sin el dato la columna queda vacía */
  students: ReadonlyMap<string, number>;
  callerId: string | null;
  pay: CommissionsApi['payBalance'];
  saveRates: PeopleApi['savePromoter'];
  onOpenCut: (row: PromoterBalance) => void;
  onDone: (message: string) => void;
}) {
  const details = useOpenRows();
  const [paying, setPaying] = useState<PromoterBalance | null>(null);
  const [editing, setEditing] = useState<{ row: PromoterBalance; level: Level } | null>(null);

  /** El botón del pago solo sale si se puede pagar. Si no, dice por qué */
  const payment = (row: PromoterBalance) => {
    if (row.balanceMxn <= 0) {
      return (
        <Badge variant="neutral">{row.balanceMxn < 0 ? copy.carried : copy.nothingToPay}</Badge>
      );
    }
    // El servidor no deja que un admin registre su propio pago
    if (row.promoterId === callerId) {
      return <span className="max-w-40 text-xs text-fg-muted">{copy.ownPayment}</span>;
    }
    return (
      <Button
        variant="tint"
        size="sm"
        className="min-h-touch sm:min-h-9"
        aria-label={copy.payFor(nameOf(row))}
        onClick={() => {
          setPaying(row);
        }}
      >
        {copy.payButton}
      </Button>
    );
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
          setEditing({ row, level });
        }}
      >
        {value}
      </RowAction>
    );
  };

  const detail = (row: PromoterBalance) => {
    if (!details.isOpen(row.promoterId)) return null;
    return (
      <div className="flex flex-col gap-4 rounded-lg bg-muted p-4">
        <dl
          aria-label={copy.detailOf(nameOf(row))}
          className="m-0 grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-x-4 gap-y-3 text-sm"
        >
          {[
            { name: copy.colDirect, value: rate(row, 'direct') },
            { name: copy.colSecond, value: rate(row, 'second') },
            {
              name: referralsLaneText.admin.columns.students,
              value: students.get(row.promoterId)?.toLocaleString('es-MX') ?? '',
            },
          ].map((item) => (
            <div key={item.name} className="flex flex-col">
              <dt className="text-xs text-fg-muted">{item.name}</dt>
              <dd className="m-0 font-semibold tabular-nums">{item.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  };

  return (
    <>
      <ResultTable
        flat
        caption={copy.balancesTitle}
        rows={rows}
        rowKey={(row) => row.promoterId}
        detail={detail}
        columns={[
          {
            id: 'promoter',
            header: copy.colPromoter,
            title: true,
            className: 'align-middle',
            cell: (row) => (
              <>
                <RowToggle
                  open={details.isOpen(row.promoterId)}
                  onToggle={() => {
                    details.toggle(row.promoterId);
                  }}
                >
                  <Avatar name={nameOf(row)} className="shrink-0" />
                  <span className="min-w-0 break-words">{nameOf(row)}</span>
                </RowToggle>
                {row.email ? (
                  <span className="block pl-17 text-xs font-normal break-all text-fg-muted">
                    {row.email}
                  </span>
                ) : null}
              </>
            ),
          },
          {
            id: 'status',
            header: copy.colStatus,
            className: 'align-middle',
            cell: (row) => (
              <Badge variant={row.active ? 'success' : 'neutral'}>
                {row.active ? copy.active : copy.inactive}
              </Badge>
            ),
          },
          {
            id: 'available',
            header: copy.colAvailable,
            ...money,
            cell: (row) => formatMxn(row.availableMxn),
          },
          {
            id: 'pending',
            header: copy.colPending,
            ...money,
            cell: (row) => formatMxn(row.pendingMxn),
          },
          { id: 'paid', header: copy.colPaid, ...money, cell: (row) => formatMxn(row.paidMxn) },
          {
            id: 'balance',
            header: copy.colBalance,
            ...money,
            cell: (row) => (
              <span className={cn('font-bold', row.balanceMxn < 0 && statusTone.bad)}>
                {formatMxn(row.balanceMxn)}
              </span>
            ),
          },
          {
            id: 'actions',
            header: copy.colActions,
            actions: true,
            className: 'align-middle',
            cell: (row) => (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <RowAction
                  aria-label={copy.openCutOf(nameOf(row))}
                  onClick={() => {
                    onOpenCut(row);
                  }}
                >
                  {copy.open}
                </RowAction>
                {payment(row)}
              </div>
            ),
          },
        ]}
      />
      {editing === null ? null : (
        <RatesDrawer
          row={editing.row}
          level={editing.level}
          saveRates={saveRates}
          onDone={(message) => {
            setEditing(null);
            onDone(message);
          }}
          onCancel={() => {
            setEditing(null);
          }}
        />
      )}
      {paying === null ? null : (
        <PayDrawer
          row={paying}
          pay={pay}
          onDone={(message) => {
            setPaying(null);
            onDone(message);
          }}
          onCancel={() => {
            setPaying(null);
          }}
        />
      )}
    </>
  );
}

function PayDrawer({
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
    <SideDrawer
      open
      onClose={() => {
        if (!busy) onCancel();
      }}
      title={copy.payTitle}
      icon={Banknote}
      closeLabel={text.payments.close}
      footer={
        <div className="flex flex-col gap-3">
          {error ? (
            <p role="alert" className="m-0 text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={busy} onClick={onCancel}>
              {text.cancel}
            </Button>
            <Button disabled={busy} aria-busy={busy} onClick={() => void confirm()}>
              {copy.payConfirm}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="m-0 text-base text-fg">
          {copy.payBody(nameOf(row), formatMxn(row.balanceMxn))}
        </p>
        <TextField
          label={copy.referenceLabel}
          hint={copy.referenceHint}
          value={reference}
          maxLength={120}
          autoComplete="off"
          onChange={(event) => {
            setReference(event.target.value);
          }}
        />
      </div>
    </SideDrawer>
  );
}

function RatesDrawer({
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
    <SideDrawer
      open
      onClose={() => {
        if (!busy) onCancel();
      }}
      title={copy.ratesTitle(nameOf(row))}
      icon={Percent}
      closeLabel={text.payments.close}
      footer={
        <div className="flex flex-col gap-3">
          {error ? (
            <p role="alert" className="m-0 text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={busy} onClick={onCancel}>
              {text.cancel}
            </Button>
            <Button disabled={busy} aria-busy={busy} onClick={() => void save()}>
              {copy.ratesSave}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="m-0 text-sm text-fg-muted">{copy.ratesBody}</p>
        {ordered.map((field) => (
          <TextField
            key={field.id}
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
    </SideDrawer>
  );
}
