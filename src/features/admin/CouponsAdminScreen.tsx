// Cupones del carrito (panel de cursos, pestaña Cupones). La lista con sus usos pagados, en espera y fuera del tope, lo
// descontado, y los botones para apagar y activar. Arriba o abajo, el formulario para crear uno. Después de creado, el
// código, el tipo y el valor no cambian (lo hace cumplir la base). Los montos los teclea el admin, aquí no hay ninguno
import { useState } from 'react';
import { loadCloud } from '@/data/cloud/client';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { formatMxn } from '@/data/admin/courses/money';
import {
  createCouponsApi,
  type Coupon,
  type CouponResult,
  type CouponsApi,
} from '@/data/commerce/couponsAdmin';
import { t } from '@/i18n/es-MX';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { CouponForm, type LoadTargets } from './CouponForm';
import { ActionNote, Panel } from './CourseAdminShared';
import { showDate } from './courseAdminDates';
import { useCourseAdminLoad } from './courseAdminState';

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

const STATUS_VARIANT = { active: 'success', inactive: 'neutral', ended: 'warning' } as const;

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
  const [reloadKey, setReloadKey] = useState(0);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const list = useCourseAdminLoad(() => api.list(), String(reloadKey));

  const toggle = async (coupon: Coupon) => {
    if (busyId !== null) return;
    setBusyId(coupon.id);
    setNote(null);
    const result = await api.update(coupon.id, { active: !coupon.active });
    setBusyId(null);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureMessage(result) });
      return;
    }
    setNote({ kind: 'ok', text: copy.updated(coupon.code) });
    setReloadKey((value) => value + 1);
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel title={copy.title} description={copy.description}>
        <ActionNote note={note} />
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
                    <span className="block text-fg-muted">{copy.uses.perUser(coupon.maxPerUser)}</span>
                  </>
                ),
              },
              {
                id: 'status',
                header: copy.columns.status,
                cell: (coupon) => {
                  const status = statusOf(coupon, now());
                  return <Badge variant={STATUS_VARIANT[status]}>{copy.status[status]}</Badge>;
                },
              },
              {
                id: 'actions',
                header: copy.columns.actions,
                actions: true,
                cell: (coupon) => (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="min-h-touch"
                    disabled={busyId !== null}
                    aria-label={
                      coupon.active
                        ? copy.deactivateLabel(coupon.code)
                        : copy.activateLabel(coupon.code)
                    }
                    onClick={() => void toggle(coupon)}
                  >
                    {coupon.active ? copy.deactivate : copy.activate}
                  </Button>
                ),
              },
            ]}
          />
        ) : null}
      </Panel>
      <CouponForm
        api={api}
        loadTargets={loadTargets}
        onCreated={({ code }) => {
          setNote({ kind: 'ok', text: copy.form.created(code) });
          setReloadKey((value) => value + 1);
        }}
      />
    </div>
  );
}
