// Cupones del carrito, un panel de Administración (lámina 7 de Ricardo). Arriba el renglón para crear uno y abajo el catálogo,
// con lo que lleva usado cada código y sus acciones. El código no cambia después de creado, lo demás sí y solo cuenta para
// compras nuevas. Eliminar lo quita del catálogo y conserva sus compras (lo hace cumplir la base)
import { useState } from 'react';
import { loadCloud } from '@/data/cloud/client';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { formatMxn } from '@/data/admin/courses/money';
import {
  createCouponsApi,
  type Coupon,
  type CouponPatch,
  type CouponResult,
  type CouponsApi,
} from '@/data/commerce/couponsAdmin';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { TextField } from '@/ui/components/field';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { CouponForm, type CouponPrefill } from './CouponForm';
import type { LoadTargets } from './couponTargets';
import { ActionNote, ConfirmPanel } from './CourseAdminShared';
import { endOfDayIso, showDate, todayInMerida } from './courseAdminDates';
import { useCourseAdminLoad } from './courseAdminState';
import { usePanelTarget, type PanelTarget } from './panelTarget';
import { RowAction, RowActions } from './RowAction';
import { statusTone } from './tableStyles';

const copy = t.lanes.cart.admin;

const defaultApi: CouponsApi = createCouponsApi(loadCloud);

/** Los productos y las materias que un cupón puede cubrir, de las listas del panel de cursos */
function targetsFrom(api: CourseAdminApi): LoadTargets {
  return async () => {
    const [products, subjects] = await Promise.all([api.listProducts(), api.listSubjects()]);
    if (!products.ok || !subjects.ok) return { ok: false };
    return {
      ok: true,
      targets: {
        products: products.value
          .filter((product) => product.kind !== 'plan')
          .map((product) => ({
            id: product.productId,
            title: [product.contextTitle, product.title].filter(Boolean).join(', '),
            wholeCourse: product.kind === 'subject',
          })),
        subjects: subjects.value.map((subject) => ({ id: subject.id, title: subject.title })),
      },
    };
  };
}

function failureMessage(result: Extract<CouponResult<unknown>, { ok: false }>): string {
  if (result.reason === 'invalid' && result.message) return result.message;
  if (result.reason === 'not_admin' || result.reason === 'no_session') return copy.failed.denied;
  if (result.reason === 'network') return copy.failed.network;
  if (result.reason === 'invalid') return copy.failed.invalid;
  return copy.failed.failed;
}

const statusOf = (coupon: Coupon, now: number): 'active' | 'inactive' | 'ended' =>
  !coupon.active
    ? 'inactive'
    : coupon.validUntil !== null && Date.parse(coupon.validUntil) <= now
      ? 'ended'
      : 'active';

const STATUS_TONE = {
  active: statusTone.ok,
  inactive: statusTone.off,
  ended: statusTone.warn,
} as const;

interface Open {
  id: string;
  kind: 'edit' | 'renew' | 'remove';
}

/** El cupón que otro panel pidió crear. Viene del estado de la navegación, así que se revisa antes de usarlo */
function prefillOf(target: PanelTarget | null): CouponPrefill | undefined {
  const wanted: unknown = target?.coupon;
  if (typeof wanted !== 'object' || wanted === null) return undefined;
  const { code, percent } = wanted as Record<string, unknown>;
  if (typeof code !== 'string' || code.trim() === '') return undefined;
  return { code: code.trim(), percent: typeof percent === 'number' ? percent : null };
}

export function CouponsAdminScreen({
  api = defaultApi,
  courses = courseAdminApi,
  loadTargets = targetsFrom(courses),
  now = () => Date.now(),
}: {
  api?: CouponsApi;
  courses?: CourseAdminApi;
  loadTargets?: LoadTargets;
  now?: () => number;
}) {
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const list = useCourseAdminLoad(() => api.list(), 'cupones');
  const { target, key: targetKey } = usePanelTarget();
  const prefill = prefillOf(target);

  const done = (text: string) => {
    setOpen(null);
    setNote({ kind: 'ok', text });
    list.refresh();
  };

  const change = async (coupon: Coupon, patch: CouponPatch) => {
    if (busyId !== null) return;
    setBusyId(coupon.id);
    setNote(null);
    const result = await api.update(coupon.id, patch);
    setBusyId(null);
    if (result.ok) done(copy.updated(coupon.code));
    else setNote({ kind: 'error', text: failureMessage(result) });
  };

  const openPanel = (coupon: Coupon, kind: Open['kind']) => {
    setNote(null);
    setOpen(open?.id === coupon.id && open.kind === kind ? null : { id: coupon.id, kind });
  };

  const detail = (coupon: Coupon) => {
    if (open?.id !== coupon.id) return null;
    const close = () => {
      setOpen(null);
    };
    if (open.kind === 'edit') {
      return (
        <div className="rounded-lg border-[1.5px] border-line-strong bg-panel p-4">
          <CouponForm
            api={api}
            loadTargets={loadTargets}
            coupon={coupon}
            onDone={(code) => {
              done(copy.updated(code));
            }}
            onCancel={close}
          />
        </div>
      );
    }
    if (open.kind === 'renew') {
      return (
        <RenewPanel
          api={api}
          coupon={coupon}
          onDone={() => {
            done(copy.updated(coupon.code));
          }}
          onCancel={close}
        />
      );
    }
    return (
      <RemovePanel
        api={api}
        coupon={coupon}
        onDone={() => {
          done(copy.removed(coupon.code));
        }}
        onCancel={close}
      />
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="cupon-nuevo" className="flex flex-col gap-3">
        <h3 id="cupon-nuevo" className="text-base font-bold">
          {copy.form.title}
        </h3>
        {/* Con un cupón pedido desde otro panel el formulario nace con su código. Otra navegación lo arma de nuevo */}
        <CouponForm
          key={prefill ? targetKey : 'nuevo'}
          api={api}
          loadTargets={loadTargets}
          prefill={prefill}
          onDone={(code) => {
            done(copy.form.created(code));
          }}
        />
      </section>
      <ActionNote note={note} />
      <Disclosure
        defaultOpen
        title={<span className="text-base font-bold">{copy.listLabel}</span>}
        className="border-0 [&>summary]:px-0 [&>summary]:hover:bg-transparent"
        bodyClassName="border-0 px-0"
      >
        {list.state.status === 'loading' ? <LoadingState /> : null}
        {list.state.status === 'failed' ? (
          <div className="flex flex-col items-start gap-2">
            <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
              {failureMessage({
                ok: false,
                reason: list.state.failure.reason,
                ...(list.state.failure.message ? { message: list.state.failure.message } : {}),
              })}
            </p>
            <Button variant="secondary" size="sm" onClick={list.reload}>
              {copy.retry}
            </Button>
          </div>
        ) : null}
        {list.state.status === 'ready' && list.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.empty}</p>
        ) : null}
        {list.state.status === 'ready' && list.state.value.length > 0 ? (
          <ResultTable
            caption={copy.listLabel}
            rows={list.state.value}
            rowKey={(coupon) => coupon.id}
            detail={detail}
            columns={[
              {
                id: 'code',
                header: copy.columns.code,
                title: true,
                cell: (coupon) => <span className="font-semibold break-all">{coupon.code}</span>,
              },
              {
                id: 'discount',
                header: copy.columns.discount,
                cell: (coupon) => (
                  <>
                    <span className="block">
                      {coupon.kind === 'percent'
                        ? copy.percentOf(String(coupon.value))
                        : formatMxn(coupon.value)}
                    </span>
                    <span className="text-fg-muted">{copy.kinds[coupon.kind]}</span>
                  </>
                ),
              },
              {
                id: 'scope',
                header: copy.columns.scope,
                cell: (coupon) => (
                  <>
                    <span className="block">{copy.scopes[coupon.scope]}</span>
                    {coupon.scope !== 'all' ? (
                      <span className="text-fg-muted">
                        {copy.scopeCount(coupon.scope, coupon.targetCount)}
                      </span>
                    ) : null}
                  </>
                ),
              },
              {
                id: 'validity',
                header: copy.columns.validity,
                cell: (coupon) => (
                  <>
                    <span className="block">{copy.validity.from(showDate(coupon.validFrom))}</span>
                    <span className="text-fg-muted">
                      {coupon.validUntil
                        ? copy.validity.until(showDate(coupon.validUntil))
                        : copy.validity.noEnd}
                    </span>
                  </>
                ),
              },
              {
                id: 'uses',
                header: copy.columns.uses,
                cell: (coupon) => (
                  <>
                    <span className="block">
                      {copy.uses.paid(coupon.paidUses, coupon.maxRedemptions)}
                    </span>
                    {coupon.pendingUses > 0 ? (
                      <span className="block text-fg-muted">
                        {copy.uses.pending(coupon.pendingUses)}
                      </span>
                    ) : null}
                    {coupon.overLimitUses > 0 ? (
                      <span className="block text-warning">
                        {copy.uses.overLimit(coupon.overLimitUses)}
                      </span>
                    ) : null}
                    <span className="block text-fg-muted">
                      {copy.uses.given(formatMxn(coupon.discountGivenMxn))}
                    </span>
                    <span className="block text-fg-muted">
                      {copy.uses.perUser(coupon.maxPerUser)}
                    </span>
                  </>
                ),
              },
              {
                id: 'status',
                header: copy.columns.status,
                cell: (coupon) => {
                  const status = statusOf(coupon, now());
                  return <span className={STATUS_TONE[status]}>{copy.status[status]}</span>;
                },
              },
              {
                id: 'actions',
                header: copy.columns.actions,
                actions: true,
                cell: (coupon) => {
                  const status = statusOf(coupon, now());
                  const busy = busyId !== null;
                  return (
                    <RowActions>
                      {status === 'ended' ? (
                        <RowAction
                          disabled={busy}
                          aria-label={copy.renewLabel(coupon.code)}
                          onClick={() => {
                            openPanel(coupon, 'renew');
                          }}
                        >
                          {copy.renew}
                        </RowAction>
                      ) : (
                        <RowAction
                          disabled={busy}
                          aria-label={
                            coupon.active
                              ? copy.deactivateLabel(coupon.code)
                              : copy.activateLabel(coupon.code)
                          }
                          onClick={() => void change(coupon, { active: !coupon.active })}
                        >
                          {coupon.active ? copy.deactivate : copy.activate}
                        </RowAction>
                      )}
                      <RowAction
                        disabled={busy}
                        aria-label={copy.editLabel(coupon.code)}
                        aria-expanded={open?.id === coupon.id && open.kind === 'edit'}
                        onClick={() => {
                          openPanel(coupon, 'edit');
                        }}
                      >
                        {copy.edit}
                      </RowAction>
                      <RowAction
                        disabled={busy}
                        aria-label={copy.removeLabel(coupon.code)}
                        onClick={() => {
                          openPanel(coupon, 'remove');
                        }}
                      >
                        {copy.remove}
                      </RowAction>
                    </RowActions>
                  );
                },
              },
            ]}
          />
        ) : null}
      </Disclosure>
    </div>
  );
}

interface CouponPanelProps {
  api: CouponsApi;
  coupon: Coupon;
  onDone: () => void;
  onCancel: () => void;
}

/** Otra fecha final para un cupón que ya venció */
function RenewPanel({ api, coupon, onDone, onCancel }: CouponPanelProps) {
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const renew = async () => {
    const until = day < todayInMerida() ? null : endOfDayIso(day);
    if (until === null) {
      setError(copy.renewNeeded);
      return;
    }
    setBusy(true);
    const result = await api.update(coupon.id, { validUntil: until });
    setBusy(false);
    if (result.ok) onDone();
    else setError(failureMessage(result));
  };
  return (
    <ConfirmPanel
      tone="primary"
      title={copy.renewTitle(coupon.code)}
      body={copy.renewBody}
      confirmLabel={copy.renew}
      busy={busy}
      error={error}
      onConfirm={() => void renew()}
      onCancel={onCancel}
    >
      <TextField
        label={copy.renewUntil}
        type="date"
        className="max-w-48"
        value={day}
        onChange={(event) => {
          setDay(event.target.value);
        }}
      />
    </ConfirmPanel>
  );
}

function RemovePanel({ api, coupon, onDone, onCancel }: CouponPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    const result = await api.remove(coupon.id);
    setBusy(false);
    if (result.ok) onDone();
    else setError(failureMessage(result));
  };
  return (
    <ConfirmPanel
      title={copy.removeTitle(coupon.code)}
      body={copy.removeBody}
      confirmLabel={copy.removeConfirm}
      busy={busy}
      error={error}
      onConfirm={() => void remove()}
      onCancel={onCancel}
    />
  );
}
