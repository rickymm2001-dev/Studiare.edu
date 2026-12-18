// El cupón en un solo renglón (lámina 7 de Ricardo). Sirve para crearlo y, sin el código, para editarlo. Los montos y los
// porcentajes los teclea el admin, aquí no hay ninguno. La validación de aquí solo ahorra un viaje, la que cuenta es la de la
// base (admin_create_coupon y admin_update_coupon), y su mensaje en español se muestra tal cual
import { useState, type SyntheticEvent } from 'react';
import {
  COUPON_CODE,
  type Coupon,
  type CouponPatch,
  type CouponsApi,
} from '@/data/commerce/couponsAdmin';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { endOfDayIso, todayInMerida } from './courseAdminDates';
import { CouponTargetsField } from './CouponTargetsField';
import { NO_CHOICE, type LoadTargets, type TargetChoice } from './couponTargets';

const copy = t.lanes.cart.admin.form;

/** Las letras de un código nuevo */
const CODE_MAX = 15;

type Kind = 'percent' | 'fixed';
type Errors = Partial<
  Record<'code' | 'kind' | 'value' | 'uses' | 'until' | 'targets' | 'form', string>
>;

/** Un número tecleado, con punto o coma. NaN si no lo es */
const readNumber = (raw: string): number => Number(raw.trim().replace(',', '.'));
const decimals = (value: number): number => (String(value).split('.')[1] ?? '').length;
const dayOf = (iso: string | null): string => (iso === null ? '' : todayInMerida(new Date(iso)));

const choiceOf = (coupon: Coupon): TargetChoice => ({
  scope: coupon.scope,
  ids: new Set(
    coupon.scope === 'products'
      ? coupon.productIds
      : coupon.scope === 'subjects'
        ? coupon.subjectIds
        : [],
  ),
});

const sameIds = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.size === b.size && [...a].every((id) => b.has(id));

/** Lo que ya se sabe de un cupón por crear, como el código que promete una encuesta */
export interface CouponPrefill {
  code: string;
  percent: number | null;
}

export function CouponForm({
  api,
  loadTargets,
  coupon,
  prefill,
  onDone,
  onCancel,
}: {
  api: CouponsApi;
  loadTargets: LoadTargets;
  /** El cupón que se edita. Sin él, el formulario crea uno */
  coupon?: Coupon;
  /** Con qué empieza un cupón nuevo. El admin lo puede cambiar antes de crearlo */
  prefill?: CouponPrefill | undefined;
  onDone: (code: string) => void;
  onCancel?: () => void;
}) {
  const start = coupon ? undefined : prefill;
  const startPercent = start?.percent != null && start.percent > 0 ? start.percent : null;
  const [code, setCode] = useState(start?.code.toUpperCase() ?? '');
  const [kind, setKind] = useState<Kind | ''>(
    coupon?.kind ?? (startPercent !== null ? 'percent' : ''),
  );
  const [value, setValue] = useState(
    coupon ? String(coupon.value) : startPercent !== null ? String(startPercent) : '',
  );
  const [uses, setUses] = useState(coupon?.maxRedemptions ? String(coupon.maxRedemptions) : '');
  const [until, setUntil] = useState(dayOf(coupon?.validUntil ?? null));
  const [choice, setChoice] = useState<TargetChoice>(coupon ? choiceOf(coupon) : NO_CHOICE);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;
    const found: Errors = {};
    const cleanCode = coupon ? coupon.code : code.trim().toUpperCase();
    if (!coupon && !COUPON_CODE.test(cleanCode)) found.code = copy.errors.code;
    if (kind === '') found.kind = copy.errors.kind;
    const amount = readNumber(value);
    if (value.trim() === '' || !Number.isFinite(amount) || amount <= 0)
      found.value = copy.errors.value;
    else if (kind === 'percent' && (amount >= 100 || decimals(amount) > 2))
      found.value = copy.errors.valuePercent;
    else if (decimals(amount) > 2) found.value = copy.errors.valueFixed;
    let max: number | null = null;
    if (uses.trim() !== '') {
      max = Number(uses);
      if (!Number.isInteger(max) || max <= 0) found.uses = copy.errors.uses;
    }
    // Una fecha que ya estaba y no se tocó no estorba para cambiar lo demás
    const untilChanged = until !== dayOf(coupon?.validUntil ?? null);
    const untilIso = until === '' ? null : endOfDayIso(until);
    if (untilChanged && until !== '' && (untilIso === null || until < todayInMerida())) {
      found.until = copy.errors.until;
    }
    if (choice.scope === null) found.targets = copy.errors.targets;
    setErrors(found);
    if (Object.keys(found).length > 0 || kind === '' || choice.scope === null) return;

    const scope = choice.scope;
    const productIds = scope === 'products' ? [...choice.ids] : [];
    const subjectIds = scope === 'subjects' ? [...choice.ids] : [];
    const patch: CouponPatch = {};
    if (coupon) {
      if (kind !== coupon.kind || amount !== coupon.value) {
        patch.kind = kind;
        patch.value = amount;
      }
      if (max !== coupon.maxRedemptions) patch.maxRedemptions = max;
      if (untilChanged) patch.validUntil = untilIso;
      const before = choiceOf(coupon);
      if (scope !== before.scope || !sameIds(choice.ids, before.ids)) {
        patch.scope = scope;
        patch.productIds = productIds;
        patch.subjectIds = subjectIds;
      }
      if (Object.keys(patch).length === 0) {
        onCancel?.();
        return;
      }
    }
    setBusy(true);
    const result = coupon
      ? await api.update(coupon.id, patch)
      : await api.create({
          code: cleanCode,
          kind,
          value: amount,
          validFrom: null,
          validUntil: untilIso,
          maxRedemptions: max,
          maxPerUser: 1,
          scope,
          productIds,
          subjectIds,
          note: null,
        });
    setBusy(false);
    if (!result.ok) {
      setErrors({
        form:
          result.reason === 'duplicate'
            ? copy.errors.duplicate
            : result.reason === 'not_admin' || result.reason === 'no_session'
              ? copy.errors.denied
              : result.reason === 'invalid' && result.message
                ? result.message
                : copy.errors.failed,
      });
      return;
    }
    if (!coupon) {
      setCode('');
      setKind('');
      setValue('');
      setUses('');
      setUntil('');
      setChoice(NO_CHOICE);
    }
    onDone(cleanCode);
  };

  return (
    <form
      aria-label={coupon ? copy.editTitle(coupon.code) : copy.title}
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex flex-col gap-3"
    >
      <div
        className={cn(
          'grid grid-cols-2 items-start gap-x-5 gap-y-4',
          coupon
            ? 'lg:grid-cols-[9.5rem_8rem_5.5rem_10rem_minmax(0,1fr)_auto]'
            : 'lg:grid-cols-[11rem_9.5rem_7rem_5.5rem_10rem_minmax(0,1fr)_auto]',
        )}
      >
        {coupon ? null : (
          <TextField
            className="col-span-2 lg:col-span-1"
            label={copy.code}
            hint={copy.codeHint}
            error={errors.code ?? null}
            value={code}
            placeholder={'0'.repeat(CODE_MAX)}
            maxLength={CODE_MAX}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(event) => {
              setCode(event.target.value.toUpperCase());
            }}
          />
        )}
        <SelectField
          label={copy.kind}
          error={errors.kind ?? null}
          value={kind}
          options={[
            { value: '', label: copy.kindPlaceholder },
            { value: 'percent', label: copy.percent },
            { value: 'fixed', label: copy.fixed },
          ]}
          onChange={(event) => {
            const next = event.target.value;
            setKind(next === 'percent' || next === 'fixed' ? next : '');
          }}
        />
        <TextField
          label={copy.value}
          {...(kind === ''
            ? {}
            : { hint: kind === 'percent' ? copy.valuePercent : copy.valueFixed })}
          error={errors.value ?? null}
          value={value}
          inputMode="decimal"
          autoComplete="off"
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
        <TextField
          label={copy.uses}
          error={errors.uses ?? null}
          value={uses}
          inputMode="numeric"
          autoComplete="off"
          title={copy.usesHint}
          onChange={(event) => {
            setUses(event.target.value);
          }}
        />
        <TextField
          label={copy.until}
          error={errors.until ?? null}
          type="date"
          value={until}
          title={copy.untilHint}
          onChange={(event) => {
            setUntil(event.target.value);
          }}
        />
        <CouponTargetsField
          className="col-span-2 lg:col-span-1"
          panelClassName="col-span-full max-lg:order-none lg:order-last"
          choice={choice}
          onChange={setChoice}
          loadTargets={loadTargets}
          error={errors.targets ?? null}
        />
        <div className="col-span-2 flex flex-wrap gap-2 lg:col-span-1 lg:pt-7">
          <Button type="submit" disabled={busy}>
            {busy ? copy.submitting : coupon ? copy.save : copy.submit}
          </Button>
          {onCancel ? (
            <Button variant="ghost" disabled={busy} onClick={onCancel} type="button">
              {copy.cancel}
            </Button>
          ) : null}
        </div>
      </div>
      <p className="m-0 text-sm text-fg-muted">{coupon ? copy.editHint : copy.emptyHint}</p>
      <p role="alert" className="m-0 text-sm text-danger empty:hidden">
        {errors.form}
      </p>
    </form>
  );
}
