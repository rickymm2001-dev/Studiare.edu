// Formulario para crear un cupón. A la vista el código, el tipo y el valor. Vigencia, topes, alcance y nota van plegados en
// Más opciones, que se abre solo si algo de ahí está mal.
// Los montos y porcentajes los teclea el admin, aquí no hay ninguno. La validación de aquí solo ahorra un viaje, la que
// cuenta es la de admin_create_coupon, y su mensaje en español se muestra tal cual
import { useState, type SyntheticEvent } from 'react';
import type { Coupon, CouponsApi, NewCoupon } from '@/data/commerce/couponsAdmin';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { CheckboxField, SelectField, TextAreaField, TextField } from '@/ui/components/field';
import { endOfDayIso } from './courseAdminDates';
import { Panel } from './CourseAdminShared';

const copy = t.lanes.cart.admin.form;

export interface CouponTargets {
  products: { id: string; title: string }[];
  subjects: { id: string; title: string }[];
}

export type LoadTargets = () => Promise<{ ok: true; targets: CouponTargets } | { ok: false }>;

type Scope = 'all' | 'products' | 'subjects';
type Kind = 'percent' | 'fixed';
type Errors = Partial<
  Record<'code' | 'value' | 'dates' | 'maxRedemptions' | 'maxPerUser' | 'targets' | 'form', string>
>;

const CODE = /^[A-Za-z0-9-]{4,32}$/;

/** El inicio de un día elegido, a las 00:00 en Mérida (UTC-6, sin horario de verano) */
function startOfDayIso(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const moment = new Date(`${date}T00:00:00-06:00`);
  return Number.isNaN(moment.getTime()) ? null : moment.toISOString();
}

/** Un número tecleado, con punto o coma. NaN si no lo es */
const readNumber = (raw: string): number => Number(raw.trim().replace(',', '.'));
const decimals = (value: number): number => (String(value).split('.')[1] ?? '').length;

export function CouponForm({
  api,
  loadTargets,
  onCreated,
}: {
  api: CouponsApi;
  loadTargets: LoadTargets;
  onCreated: (coupon: Pick<Coupon, 'code'>) => void;
}) {
  const [code, setCode] = useState('');
  const [kind, setKind] = useState<Kind>('percent');
  const [value, setValue] = useState('');
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [maxRedemptions, setMaxRedemptions] = useState('');
  const [maxPerUser, setMaxPerUser] = useState('1');
  const [scope, setScope] = useState<Scope>('all');
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [targets, setTargets] = useState<
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'failed' }
    | { status: 'ready'; value: CouponTargets }
  >({ status: 'idle' });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  // Cambia cada vez que un error cae dentro de Más opciones, para volver a armarla abierta
  const [openMore, setOpenMore] = useState(0);

  const chooseScope = (next: Scope) => {
    setScope(next);
    setPicked(new Set());
    if (next !== 'all' && targets.status === 'idle') {
      setTargets({ status: 'loading' });
      void loadTargets().then((result) => {
        setTargets(result.ok ? { status: 'ready', value: result.targets } : { status: 'failed' });
      });
    }
  };

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;
    const found: Errors = {};
    const cleanCode = code.trim();
    if (!CODE.test(cleanCode)) found.code = copy.errors.code;
    const amount = readNumber(value);
    if (value.trim() === '' || !Number.isFinite(amount) || amount <= 0)
      found.value = copy.errors.value;
    else if (kind === 'percent' && amount >= 100) found.value = copy.errors.valuePercent;
    else if (decimals(amount) > 2)
      found.value = kind === 'percent' ? copy.errors.valuePercent : copy.errors.valueFixed;
    const from = validFrom === '' ? null : startOfDayIso(validFrom);
    const until = validUntil === '' ? null : endOfDayIso(validUntil);
    if (
      (validFrom !== '' && from === null) ||
      (validUntil !== '' && until === null) ||
      (from !== null && until !== null && until <= from)
    ) {
      found.dates = copy.errors.dates;
    }
    let max: number | null = null;
    if (maxRedemptions.trim() !== '') {
      max = Number(maxRedemptions);
      if (!Number.isInteger(max) || max <= 0) found.maxRedemptions = copy.errors.maxRedemptions;
    }
    const perUser = Number(maxPerUser);
    if (maxPerUser.trim() === '' || !Number.isInteger(perUser) || perUser <= 0) {
      found.maxPerUser = copy.errors.maxPerUser;
    }
    if (scope !== 'all' && picked.size === 0) found.targets = copy.errors.targets;
    setErrors(found);
    if (found.dates || found.maxRedemptions || found.maxPerUser || found.targets) {
      setOpenMore((times) => times + 1);
    }
    if (Object.keys(found).length > 0) return;

    const input: NewCoupon = {
      code: cleanCode.toUpperCase(),
      kind,
      value: amount,
      validFrom: from,
      validUntil: until,
      maxRedemptions: max,
      maxPerUser: perUser,
      scope,
      productIds: scope === 'products' ? [...picked] : [],
      subjectIds: scope === 'subjects' ? [...picked] : [],
      note: note.trim() === '' ? null : note.trim(),
    };
    setBusy(true);
    const result = await api.create(input);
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
    setCode('');
    setValue('');
    setValidFrom('');
    setValidUntil('');
    setMaxRedemptions('');
    setMaxPerUser('1');
    setNote('');
    setPicked(new Set());
    setScope('all');
    onCreated({ code: input.code });
  };

  const list =
    targets.status === 'ready'
      ? scope === 'products'
        ? targets.value.products
        : targets.value.subjects
      : [];

  return (
    <Panel title={copy.title}>
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            label={copy.code}
            hint={copy.codeHint}
            error={errors.code ?? null}
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
            }}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={32}
          />
          <SelectField
            label={copy.kind}
            value={kind}
            options={[
              { value: 'percent', label: copy.percent },
              { value: 'fixed', label: copy.fixed },
            ]}
            onChange={(event) => {
              setKind(event.target.value === 'fixed' ? 'fixed' : 'percent');
            }}
          />
          <TextField
            label={copy.value}
            hint={kind === 'percent' ? copy.valuePercentHint : copy.valueFixedHint}
            error={errors.value ?? null}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
            }}
            inputMode="decimal"
            autoComplete="off"
          />
        </div>
        <Disclosure
          key={openMore}
          title={copy.moreTitle}
          summary={copy.moreHint}
          defaultOpen={openMore > 0}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={copy.maxPerUser}
              error={errors.maxPerUser ?? null}
              value={maxPerUser}
              onChange={(event) => {
                setMaxPerUser(event.target.value);
              }}
              inputMode="numeric"
            />
            <TextField
              label={copy.validFrom}
              hint={copy.validFromHint}
              type="date"
              value={validFrom}
              onChange={(event) => {
                setValidFrom(event.target.value);
              }}
            />
            <TextField
              label={copy.validUntil}
              hint={copy.validUntilHint}
              error={errors.dates ?? null}
              type="date"
              value={validUntil}
              onChange={(event) => {
                setValidUntil(event.target.value);
              }}
            />
            <TextField
              label={copy.maxRedemptions}
              hint={copy.maxRedemptionsHint}
              error={errors.maxRedemptions ?? null}
              value={maxRedemptions}
              onChange={(event) => {
                setMaxRedemptions(event.target.value);
              }}
              inputMode="numeric"
            />
            <SelectField
              label={copy.scope}
              value={scope}
              options={[
                { value: 'all', label: copy.scopeAll },
                { value: 'products', label: copy.scopeProducts },
                { value: 'subjects', label: copy.scopeSubjects },
              ]}
              onChange={(event) => {
                const next = event.target.value;
                chooseScope(next === 'products' || next === 'subjects' ? next : 'all');
              }}
            />
          </div>
          {scope !== 'all' ? (
            <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
              <legend className="font-semibold text-fg">{copy.targetsLabel}</legend>
              {targets.status === 'loading' ? (
                <p role="status" className="m-0 text-sm text-fg-muted">
                  {copy.targetsLoading}
                </p>
              ) : null}
              {targets.status === 'failed' || (targets.status === 'ready' && list.length === 0) ? (
                <p className="m-0 text-sm text-fg-muted">{copy.targetsEmpty}</p>
              ) : null}
              {list.map((item) => (
                <CheckboxField
                  key={item.id}
                  label={item.title}
                  checked={picked.has(item.id)}
                  onChange={(event) => {
                    setPicked((current) => {
                      const next = new Set(current);
                      if (event.target.checked) next.add(item.id);
                      else next.delete(item.id);
                      return next;
                    });
                  }}
                />
              ))}
              {errors.targets ? (
                <p role="alert" className="m-0 text-sm text-danger">
                  {errors.targets}
                </p>
              ) : null}
            </fieldset>
          ) : null}
          <TextAreaField
            label={copy.note}
            hint={copy.noteHint}
            value={note}
            maxLength={500}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
        </Disclosure>
        <p role="alert" className="m-0 text-sm text-danger empty:hidden">
          {errors.form}
        </p>
        <Button type="submit" className="self-start" disabled={busy}>
          {busy ? copy.submitting : copy.submit}
        </Button>
      </form>
    </Panel>
  );
}
