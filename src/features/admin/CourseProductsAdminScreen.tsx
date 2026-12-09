// Productos y precios (D2). Lista los productos (clase, bloque, materia y planes) con su precio vigente y sus
// meses de acceso. Crea el producto de una clase, bloque o materia, cambia los meses de acceso y la
// visibilidad, y agrega un precio nuevo. Un precio nunca se edita, se agrega un renglón, y el anterior queda
// en la historia. El precio lo teclea el admin y es el que cobra la siguiente compra, porque el cobro lee
// el precio vigente de la base. Ninguna cifra vive en este código
import { useState, type SyntheticEvent } from 'react';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminProduct, PriceBilling } from '@/data/admin/courses/courseAdminApi';
import { formatMxn, parseMoneyInput } from '@/data/admin/courses/money';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { CheckboxField, SelectField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice, Panel } from './CourseAdminShared';
import { failureOf, failureText, text, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { showDay } from './courseAdminDates';
import { CourseTargetPicker, type TargetKind } from './CourseTargetPicker';

const copy = text.products;

function nameOf(product: AdminProduct): string {
  if (product.kind === 'plan') return copy.plans[product.plan ?? ''] ?? product.plan ?? '';
  const base = `${copy.kinds[product.kind]} ${product.title ?? ''}`.trim();
  return product.contextTitle ? `${base} (${product.contextTitle})` : base;
}

function priceTexts(product: AdminProduct): string[] {
  return product.prices.map((price) =>
    product.kind === 'plan'
      ? `${formatMxn(price.amountMxn)} ${copy.billings[price.billing].toLowerCase()}`
      : formatMxn(price.amountMxn),
  );
}

const parseMonths = (value: string): number | null => {
  if (!/^\d{1,2}$/.test(value.trim())) return null;
  const n = Number(value);
  return n >= 1 && n <= 36 ? n : null;
};

export function CourseProductsAdminScreen({ api = courseAdminApi }: { api?: CourseAdminApi }) {
  const products = useCourseAdminLoad(() => api.listProducts(), 'products');
  const [managing, setManaging] = useState<string | null>(null);
  const { note, setNote } = useActionNote();

  return (
    <div className="flex flex-col gap-4">
      <Panel title={copy.title} description={copy.priceNote}>
        <ActionNote note={note} />
        {products.state.status === 'loading' ? <LoadingState /> : null}
        {products.state.status === 'failed' ? (
          <FailureNotice failure={products.state.failure} onRetry={products.reload} />
        ) : null}
        {products.state.status === 'ready' && products.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.empty}</p>
        ) : null}
        {products.state.status === 'ready' && products.state.value.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">{copy.title}</caption>
              <thead>
                <tr className="text-left text-fg-muted">
                  <th scope="col" className="py-2 pr-3">{copy.colProduct}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colPrice}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colMonths}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colVisible}</th>
                  <th scope="col" className="py-2">{copy.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {products.state.value.map((product) => (
                  <tr key={product.productId} className="border-t border-line align-top">
                    <td className="py-2 pr-3 font-semibold">{nameOf(product)}</td>
                    <td className="py-2 pr-3">
                      {product.prices.length === 0 ? (
                        <span className="text-fg-muted">{copy.noPrice}</span>
                      ) : (
                        priceTexts(product).map((line) => <span key={line} className="block">{line}</span>)
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {product.accessMonths ? copy.months(product.accessMonths) : copy.planAccess}
                    </td>
                    <td className="py-2 pr-3">
                      <Badge variant={product.visible ? 'success' : 'neutral'}>
                        {product.visible ? copy.visible : copy.hidden}
                      </Badge>
                    </td>
                    <td className="py-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={copy.manageFor(nameOf(product))}
                        aria-expanded={managing === product.productId}
                        onClick={() => { setManaging(managing === product.productId ? null : product.productId); }
                        }
                      >
                        {managing === product.productId ? copy.closeManage : copy.manage}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>
      {products.state.status === 'ready' && managing
        ? (() => {
            const product = products.state.value.find((item) => item.productId === managing);
            return product ? (
              <ProductManager
                key={product.productId}
                api={api}
                product={product}
                setNote={setNote}
                onChanged={products.reload}
              />
            ) : null;
          })()
        : null}
      <CreateProduct api={api} setNote={setNote} onCreated={products.reload} />
    </div>
  );
}

type SetNote = (note: { kind: 'ok' | 'error'; text: string }) => void;

function CreateProduct({
  api,
  setNote,
  onCreated,
}: {
  api: CourseAdminApi;
  setNote: SetNote;
  onCreated: () => void;
}) {
  const [kind, setKind] = useState<TargetKind>('subject');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [months, setMonths] = useState('');
  const [errors, setErrors] = useState<{ target?: string; months?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const accessMonths = parseMonths(months);
    const next: { target?: string; months?: string } = {};
    if (!targetId) next.target = text.access.targetNeeded;
    if (accessMonths === null) next.months = copy.monthsInvalid;
    setErrors(next);
    if (!targetId || accessMonths === null) return;
    setBusy(true);
    const result = await api.createProduct({ kind, targetId, accessMonths });
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: copy.created });
    setMonths('');
    onCreated();
  };

  return (
    <Panel title={copy.createTitle} description={copy.createHint}>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
        <SelectField
          label={copy.kindLabel}
          value={kind}
          options={(['lesson', 'block', 'subject'] as const).map((value) => ({
            value,
            label: copy.kinds[value],
          }))}
          onChange={(event) => {
            setKind(event.target.value as TargetKind);
            setTargetId(null);
          }}
        />
        <CourseTargetPicker key={kind} api={api} kind={kind} onChange={setTargetId} error={errors.target ?? null} />
        <TextField
          label={copy.monthsLabel}
          hint={copy.monthsHint}
          inputMode="numeric"
          value={months}
          error={errors.months ?? null}
          onChange={(event) => { setMonths(event.target.value); }}
        />
        <div>
          <Button type="submit" disabled={busy}>
            {busy ? copy.creating : copy.createButton}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function ProductManager({
  api,
  product,
  setNote,
  onChanged,
}: {
  api: CourseAdminApi;
  product: AdminProduct;
  setNote: SetNote;
  onChanged: () => void;
}) {
  const isPlan = product.kind === 'plan';
  const history = useCourseAdminLoad(() => api.listPriceHistory(product.productId), product.productId);
  // Ajustes
  const [months, setMonths] = useState(product.accessMonths ? String(product.accessMonths) : '');
  const [visible, setVisible] = useState(product.visible);
  const [monthsError, setMonthsError] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  // Precio
  const [billing, setBilling] = useState<PriceBilling>(isPlan ? 'month' : 'one_time');
  const [amount, setAmount] = useState('');
  const [stripe, setStripe] = useState('');
  const [errors, setErrors] = useState<{ amount?: string; stripe?: string }>({});
  const [pending, setPending] = useState<{ amount: number; stripe: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const saveSettings = async (event: SyntheticEvent) => {
    event.preventDefault();
    const accessMonths = isPlan ? null : parseMonths(months);
    if (!isPlan && accessMonths === null) {
      setMonthsError(copy.monthsInvalid);
      return;
    }
    setMonthsError(null);
    setSavingSettings(true);
    const result = await api.updateProduct({ productId: product.productId, accessMonths, visible });
    setSavingSettings(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: copy.settingsSaved });
    onChanged();
  };

  const askPrice = (event: SyntheticEvent) => {
    event.preventDefault();
    const value = parseMoneyInput(amount);
    const next: { amount?: string; stripe?: string } = {};
    if (value === null) next.amount = copy.priceInvalid;
    const stripeId = stripe.trim();
    if (billing !== 'one_time' && !/^price_[A-Za-z0-9]{1,250}$/.test(stripeId)) {
      next.stripe = copy.stripeInvalid;
    }
    setErrors(next);
    if (value === null || next.stripe) return;
    setConfirmError(null);
    setPending({ amount: value, stripe: billing === 'one_time' ? null : stripeId });
  };

  const confirmPrice = async () => {
    if (!pending) return;
    setBusy(true);
    const result = await api.setProductPrice({
      productId: product.productId,
      amountMxn: pending.amount,
      billing,
      stripePriceId: pending.stripe,
    });
    setBusy(false);
    if (!result.ok) {
      setConfirmError(failureText(failureOf(result)));
      return;
    }
    setPending(null);
    setAmount('');
    setStripe('');
    setNote({ kind: 'ok', text: copy.priceSaved });
    history.reload();
    onChanged();
  };

  const current = product.prices.find((price) => price.billing === billing);

  return (
    <Panel title={nameOf(product)}>
      <form onSubmit={(event) => void saveSettings(event)} className="flex flex-col gap-3">
        <h3 className="text-base font-bold">{copy.settingsTitle}</h3>
        {isPlan ? null : (
          <TextField
            label={copy.monthsLabel}
            hint={copy.settingsNote}
            inputMode="numeric"
            value={months}
            error={monthsError}
            onChange={(event) => { setMonths(event.target.value); }}
          />
        )}
        <CheckboxField
          label={copy.visibleLabel}
          hint={copy.visibleHint}
          checked={visible}
          onChange={(event) => { setVisible(event.target.checked); }}
        />
        <div>
          <Button type="submit" variant="secondary" disabled={savingSettings}>
            {copy.settingsButton}
          </Button>
        </div>
      </form>
      <form onSubmit={askPrice} className="flex flex-col gap-3">
        <h3 className="text-base font-bold">{copy.priceTitle}</h3>
        {isPlan ? (
          <SelectField
            label={copy.billingLabel}
            value={billing}
            options={(['month', 'year'] as const).map((value) => ({
              value,
              label: copy.billings[value],
            }))}
            onChange={(event) => {
              setBilling(event.target.value as PriceBilling);
              setPending(null);
            }}
          />
        ) : null}
        <TextField
          label={copy.priceAmountLabel}
          hint={copy.priceAmountHint}
          inputMode="decimal"
          value={amount}
          error={errors.amount ?? null}
          onChange={(event) => {
            setAmount(event.target.value);
            setPending(null);
          }}
        />
        {billing === 'one_time' ? null : (
          <TextField
            label={copy.stripeLabel}
            hint={copy.stripeHint}
            value={stripe}
            error={errors.stripe ?? null}
            onChange={(event) => {
              setStripe(event.target.value);
              setPending(null);
            }}
          />
        )}
        <div>
          <Button type="submit" disabled={busy}>
            {copy.priceButton}
          </Button>
        </div>
      </form>
      {pending ? (
        <ConfirmPanel
          title={copy.priceConfirmTitle}
          body={copy.priceConfirmBody(
            nameOf(product),
            formatMxn(pending.amount),
            current ? formatMxn(current.amountMxn) : null,
          )}
          confirmLabel={copy.priceConfirm}
          tone="primary"
          busy={busy}
          error={confirmError}
          onConfirm={() => void confirmPrice()}
          onCancel={() => { setPending(null); }}
        />
      ) : null}
      <section aria-label={copy.historyTitle} className="flex flex-col gap-2">
        <h3 className="text-base font-bold">{copy.historyTitle}</h3>
        {history.state.status === 'loading' ? <LoadingState /> : null}
        {history.state.status === 'failed' ? (
          <FailureNotice failure={history.state.failure} onRetry={history.reload} />
        ) : null}
        {history.state.status === 'ready' && history.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.historyEmpty}</p>
        ) : null}
        {history.state.status === 'ready' && history.state.value.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {history.state.value.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-2">
                <span>
                  {copy.historyRow(
                    formatMxn(entry.amountMxn),
                    copy.billings[entry.billing].toLowerCase(),
                    showDay(entry.validFrom),
                  )}
                </span>
                {entry.isCurrent ? <Badge variant="success">{copy.historyCurrent}</Badge> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </Panel>
  );
}
