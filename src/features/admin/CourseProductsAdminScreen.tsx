// Productos y precios (D2). Lista los productos (clase, bloque, materia y planes) con su precio vigente y sus
// meses de acceso. Crea el producto de una clase, bloque o materia, cambia los meses de acceso y la
// visibilidad, y agrega un precio nuevo. Un precio nunca se edita, se agrega un renglón, y el anterior queda
// en la historia. El precio lo teclea el admin y es el que cobra la siguiente compra, porque el cobro lee
// el precio vigente de la base. Ninguna cifra vive en este código
import { useState, type SyntheticEvent } from 'react';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminProduct } from '@/data/admin/courses/courseAdminApi';
import { formatMxn, parseMoneyInput } from '@/data/admin/courses/money';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { CheckboxField, SelectField, TextField } from '@/ui/components/field';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice, Panel } from './CourseAdminShared';
import {
  failureOf,
  failureText,
  text,
  useActionNote,
  useCourseAdminLoad,
} from './courseAdminState';
import { showDay } from './courseAdminDates';
import { CourseTargetPicker, type TargetKind } from './CourseTargetPicker';

const copy = text.products;

function nameOf(product: AdminProduct): string {
  if (product.kind === 'plan') return copy.plans[product.plan ?? ''] ?? product.plan ?? '';
  // El tipo (Clase, Bloque, Materia) va aparte como insignia, no pegado al título
  const base = product.title ?? copy.kinds[product.kind];
  return product.contextTitle ? `${base} (${product.contextTitle})` : base;
}

// Para el lector de pantalla y los títulos de panel, donde no hay insignia. No repite el tipo si el título ya lo trae
function fullNameOf(product: AdminProduct): string {
  const name = nameOf(product);
  if (product.kind === 'plan') return name;
  const kind = copy.kinds[product.kind];
  return name.toLowerCase().startsWith(kind.toLowerCase()) ? name : `${kind} ${name}`;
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
          <ResultTable
            caption={copy.title}
            rows={products.state.value}
            rowKey={(product) => product.productId}
            columns={[
              {
                id: 'product',
                header: copy.colProduct,
                title: true,
                cell: (product) => (
                  <span className="flex flex-wrap items-center gap-2">
                    <span>{nameOf(product)}</span>
                    {product.kind === 'plan' ? null : <Badge>{copy.kinds[product.kind]}</Badge>}
                  </span>
                ),
              },
              {
                id: 'price',
                header: copy.colPrice,
                cell: (product) =>
                  product.prices.length === 0 ? (
                    <span className="text-fg-muted">{copy.noPrice}</span>
                  ) : (
                    priceTexts(product).map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))
                  ),
              },
              {
                id: 'months',
                header: copy.colMonths,
                cell: (product) =>
                  product.accessMonths ? copy.months(product.accessMonths) : copy.planAccess,
              },
              {
                id: 'visible',
                header: copy.colVisible,
                cell: (product) => (
                  <Badge variant={product.visible ? 'success' : 'neutral'}>
                    {product.visible ? copy.visible : copy.hidden}
                  </Badge>
                ),
              },
              {
                id: 'actions',
                header: copy.colActions,
                actions: true,
                cell: (product) => (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={copy.manageFor(fullNameOf(product))}
                    aria-expanded={managing === product.productId}
                    onClick={() => {
                      setManaging(managing === product.productId ? null : product.productId);
                    }}
                  >
                    {managing === product.productId ? copy.closeManage : copy.manage}
                  </Button>
                ),
              },
            ]}
          />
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
        <CourseTargetPicker
          key={kind}
          api={api}
          kind={kind}
          onChange={setTargetId}
          error={errors.target ?? null}
        />
        <TextField
          label={copy.monthsLabel}
          hint={copy.monthsHint}
          inputMode="numeric"
          value={months}
          error={errors.months ?? null}
          onChange={(event) => {
            setMonths(event.target.value);
          }}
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
  const history = useCourseAdminLoad(
    () => api.listPriceHistory(product.productId),
    product.productId,
  );
  // Ajustes
  const [months, setMonths] = useState(product.accessMonths ? String(product.accessMonths) : '');
  const [visible, setVisible] = useState(product.visible);
  const [monthsError, setMonthsError] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  // Precio
  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [pending, setPending] = useState<number | null>(null);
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
    setAmountError(value === null ? copy.priceInvalid : null);
    if (value === null) return;
    setConfirmError(null);
    setPending(value);
  };

  const confirmPrice = async () => {
    if (!pending) return;
    setBusy(true);
    const result = await api.setProductPrice({
      productId: product.productId,
      amountMxn: pending,
      billing: 'one_time',
      stripePriceId: null,
    });
    setBusy(false);
    if (!result.ok) {
      setConfirmError(failureText(failureOf(result)));
      return;
    }
    setPending(null);
    setAmount('');
    setNote({ kind: 'ok', text: copy.priceSaved });
    history.reload();
    onChanged();
  };

  const current = product.prices.find((price) => price.billing === 'one_time');

  return (
    <Panel title={fullNameOf(product)}>
      <form onSubmit={(event) => void saveSettings(event)} className="flex flex-col gap-3">
        <h3 className="text-base font-bold">{copy.settingsTitle}</h3>
        {isPlan ? null : (
          <TextField
            label={copy.monthsLabel}
            hint={copy.settingsNote}
            inputMode="numeric"
            value={months}
            error={monthsError}
            onChange={(event) => {
              setMonths(event.target.value);
            }}
          />
        )}
        <CheckboxField
          label={copy.visibleLabel}
          hint={copy.visibleHint}
          checked={visible}
          onChange={(event) => {
            setVisible(event.target.checked);
          }}
        />
        <div>
          <Button type="submit" variant="secondary" disabled={savingSettings}>
            {savingSettings ? copy.settingsSaving : copy.settingsButton}
          </Button>
        </div>
      </form>
      {isPlan ? (
        <section aria-label={copy.priceTitle} className="flex flex-col gap-2">
          <h3 className="text-base font-bold">{copy.priceTitle}</h3>
          <p className="text-sm text-fg-muted">{copy.plansLater}</p>
        </section>
      ) : (
        <form onSubmit={askPrice} className="flex flex-col gap-3">
          <h3 className="text-base font-bold">{copy.priceTitle}</h3>
          <TextField
            label={copy.priceAmountLabel}
            hint={copy.priceAmountHint}
            inputMode="decimal"
            value={amount}
            error={amountError}
            onChange={(event) => {
              setAmount(event.target.value);
              setPending(null);
            }}
          />
          <div>
            <Button type="submit" disabled={busy}>
              {copy.priceButton}
            </Button>
          </div>
        </form>
      )}
      {pending ? (
        <ConfirmPanel
          title={copy.priceConfirmTitle}
          body={copy.priceConfirmBody(
            fullNameOf(product),
            formatMxn(pending),
            current ? formatMxn(current.amountMxn) : null,
          )}
          confirmLabel={copy.priceConfirm}
          tone="primary"
          busy={busy}
          error={confirmError}
          onConfirm={() => void confirmPrice()}
          onCancel={() => {
            setPending(null);
          }}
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
