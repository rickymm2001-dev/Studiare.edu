// Cupones del carrito, un panel de Administración (lámina 7 de Ricardo). El catálogo con lo que lleva usado cada código, su buscador
// y las acciones en el menú de cada renglón. Crear, editar, renovar y eliminar se abren arriba de la tabla. El código no
// cambia después de creado, lo demás sí y solo cuenta para compras nuevas. Eliminar lo quita del catálogo y conserva sus compras (lo hace cumplir la base)
import { Pencil, Plus, Power, RotateCcw, Search, Trash2 } from 'lucide-react';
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
import { SECTION_CARD } from '@/features/shared/panels/panelSections';
import { t } from '@/i18n/es-MX';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { DataTable } from '@/ui/components/data-table';
import { TextField } from '@/ui/components/field';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { LoadingState } from '@/ui/states/states';
import { CouponForm, type CouponPrefill } from './CouponForm';
import type { LoadTargets } from './couponTargets';
import { ActionNote, ConfirmPanel } from './CourseAdminShared';
import { endOfDayIso, showDate, todayInMerida } from './courseAdminDates';
import { useCourseAdminLoad } from './courseAdminState';
import { usePanelTarget, type PanelTarget } from './panelTarget';
import { afterMenu } from './prices/afterMenu';
import { MoreButton } from './prices/MoreButton';

const copy = t.lanes.cart.admin;
const listCopy = panelsLaneText.courseAdmin.couponList;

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

const STATUS_VARIANT = { active: 'success', inactive: 'neutral', ended: 'warning' } as const;

/** El formulario se abre arriba de la tabla. Con muchos cupones, el renglón que lo pidió puede quedar lejos */
const bringIntoView = (node: HTMLElement | null) => {
  // jsdom no lo trae
  if (node && 'scrollIntoView' in node) node.scrollIntoView({ block: 'nearest' });
};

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
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  // Con un cupón pedido desde otro panel el formulario nace abierto, hasta que se cierra
  const [closedFor, setClosedFor] = useState<string | null>(null);
  // Ya creado o cancelado no se vuelve a proponer, porque ese código puede existir
  const prefill = closedFor === targetKey ? undefined : prefillOf(target);
  const formOpen = creating || prefill !== undefined;
  const closeForm = () => {
    setCreating(false);
    setClosedFor(targetKey);
  };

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
    afterMenu(() => {
      setOpen({ id: coupon.id, kind });
    });
  };

  /** Lo que se pidió desde el menú de un cupón. Va arriba de la tabla, con su código en el título */
  const detail = (coupon: Coupon | undefined) => {
    if (!open || !coupon) return null;
    const close = () => {
      setOpen(null);
    };
    if (open.kind === 'edit') {
      return (
        <div
          key={coupon.id}
          ref={bringIntoView}
          className={cn(SECTION_CARD, 'flex scroll-mt-32 flex-col gap-3')}
        >
          <h3 className="m-0 text-lg font-bold">{copy.form.editTitle(coupon.code)}</h3>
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
          key={coupon.id}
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
        key={coupon.id}
        api={api}
        coupon={coupon}
        onDone={() => {
          done(copy.removed(coupon.code));
        }}
        onCancel={close}
      />
    );
  };

  const wanted = query.trim().toUpperCase();
  const all = list.state.status === 'ready' ? list.state.value : [];
  const rows = all.filter((coupon) => coupon.code.toUpperCase().includes(wanted));

  return (
    <div className="flex flex-col gap-4">
      {formOpen ? (
        <section aria-labelledby="cupon-nuevo" className={cn(SECTION_CARD, 'flex flex-col gap-3')}>
          <h3 id="cupon-nuevo" className="m-0 text-lg font-bold">
            {copy.form.title}
          </h3>
          {/* Otra navegación con otro cupón lo arma de nuevo */}
          <CouponForm
            key={prefill ? targetKey : 'nuevo'}
            api={api}
            loadTargets={loadTargets}
            prefill={prefill}
            onDone={(code) => {
              closeForm();
              done(copy.form.created(code));
            }}
            onCancel={closeForm}
          />
        </section>
      ) : null}
      <ActionNote note={note} />
      {detail(all.find((coupon) => coupon.id === open?.id))}
      <DataTable
        caption={copy.listLabel}
        rows={rows}
        rowKey={(coupon) => coupon.id}
        selected={open?.id ?? null}
        toolbar={
          all.length > 0 || !formOpen ? (
            <>
              {all.length > 0 ? (
                <>
                  <TextField
                    type="search"
                    className="min-w-0 flex-1 max-sm:basis-full sm:max-w-72 [&_input]:min-h-10 [&_input]:text-sm max-sm:[&_input]:min-h-touch"
                    label={listCopy.searchLabel}
                    labelHidden
                    icon={<Search aria-hidden />}
                    placeholder={listCopy.searchPlaceholder}
                    autoComplete="off"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                    }}
                  />
                  <p className="m-0 text-sm text-fg-muted">{listCopy.count(rows.length)}</p>
                </>
              ) : null}
              {formOpen ? null : (
                <Button
                  size="sm"
                  className="ml-auto max-sm:min-h-touch"
                  onClick={() => {
                    setNote(null);
                    setCreating(true);
                  }}
                >
                  <Plus aria-hidden />
                  {listCopy.create}
                </Button>
              )}
            </>
          ) : null
        }
        empty={
          list.state.status === 'loading' ? (
            <LoadingState />
          ) : list.state.status === 'failed' ? (
            <div className="flex flex-col items-center gap-2">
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
          ) : (
            <p className="m-0 text-sm">{all.length === 0 ? copy.empty : listCopy.noMatch}</p>
          )
        }
        columns={[
          {
            id: 'code',
            header: copy.columns.code,
            title: true,
            cell: (coupon) => (
              <span className="font-semibold break-all sm:break-normal">{coupon.code}</span>
            ),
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
                <span className="flex flex-wrap gap-x-3 text-fg-muted">
                  <span>{copy.uses.given(formatMxn(coupon.discountGivenMxn))}</span>
                  <span>{copy.uses.perUser(coupon.maxPerUser)}</span>
                </span>
              </>
            ),
          },
          {
            id: 'status',
            header: copy.columns.status,
            cell: (coupon) => {
              const status = statusOf(coupon, now());
              return (
                <Badge variant={STATUS_VARIANT[status]} dot>
                  {copy.status[status]}
                </Badge>
              );
            },
          },
          {
            id: 'actions',
            header: <span className="sr-only">{copy.columns.actions}</span>,
            actions: true,
            corner: true,
            align: 'right',
            cell: (coupon) => {
              const status = statusOf(coupon, now());
              return (
                <Menu
                  trigger={
                    <MoreButton label={listCopy.menuFor(coupon.code)} busy={busyId !== null} />
                  }
                >
                  {status === 'ended' ? (
                    <MenuItem
                      aria-label={copy.renewLabel(coupon.code)}
                      onSelect={() => {
                        openPanel(coupon, 'renew');
                      }}
                    >
                      <RotateCcw aria-hidden />
                      {copy.renew}
                    </MenuItem>
                  ) : (
                    <MenuItem
                      aria-label={
                        coupon.active
                          ? copy.deactivateLabel(coupon.code)
                          : copy.activateLabel(coupon.code)
                      }
                      onSelect={() => void change(coupon, { active: !coupon.active })}
                    >
                      <Power aria-hidden />
                      {coupon.active ? copy.deactivate : copy.activate}
                    </MenuItem>
                  )}
                  <MenuItem
                    aria-label={copy.editLabel(coupon.code)}
                    onSelect={() => {
                      openPanel(coupon, 'edit');
                    }}
                  >
                    <Pencil aria-hidden />
                    {copy.edit}
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem
                    danger
                    aria-label={copy.removeLabel(coupon.code)}
                    onSelect={() => {
                      openPanel(coupon, 'remove');
                    }}
                  >
                    <Trash2 aria-hidden />
                    {copy.remove}
                  </MenuItem>
                </Menu>
              );
            },
          },
        ]}
      />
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
