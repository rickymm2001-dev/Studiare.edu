// El cupón en dos renglones, los datos cortos arriba y a qué se aplica abajo, donde cabe el nombre del curso. Sirve para crearlo y, sin el código, para editarlo. Los montos y los
// porcentajes los teclea el admin, aquí no hay ninguno. La validación de aquí solo ahorra un viaje, la que cuenta es la de la
// base (admin_create_coupon y admin_update_coupon), y su mensaje en español se muestra tal cual.
// Lo que se cambia poco (desde cuándo vale, los usos por persona y la nota interna) va plegado debajo del renglón
import { useState, type SyntheticEvent } from 'react';
import {
  COUPON_CODE,
  type Coupon,
  type CouponPatch,
  type CouponsApi,
} from '@/data/commerce/couponsAdmin';
import { t } from '@/i18n/es-MX';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { SelectField, TextField } from '@/ui/components/field';
import { endOfDayIso, todayInMerida } from './courseAdminDates';
import { CouponTargetsField } from './CouponTargetsField';
import { NO_CHOICE, type LoadTargets, type TargetChoice } from './couponTargets';

const copy = t.lanes.cart.admin.form;
const more = panelsLaneText.courseAdmin.couponExtras;

/** Las letras de un código nuevo */
const CODE_MAX = 15;
/** Las letras de la nota interna, las mismas que guarda la base */
const NOTE_MAX = 500;

type Kind = 'percent' | 'fixed';
type Errors = Partial<
  Record<
    'code' | 'kind' | 'value' | 'uses' | 'until' | 'targets' | 'from' | 'perUser' | 'note' | 'form',
    string
  >
>;

/** Un número tecleado, con punto o coma. NaN si no lo es */
const readNumber = (raw: string): number => Number(raw.trim().replace(',', '.'));
const decimals = (value: number): number => (String(value).split('.')[1] ?? '').length;
const dayOf = (iso: string | null): string => (iso === null ? '' : todayInMerida(new Date(iso)));

/** El primer momento de un día elegido (AAAA-MM-DD) en Mérida. null si no es una fecha válida */
function startOfDayIso(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const moment = new Date(`${date}T00:00:00-06:00`);
  return Number.isNaN(moment.getTime()) ? null : moment.toISOString();
}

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
  // Vacío es que vale desde que se crea. En un cupón que ya existe sale el día en que empezó
  const [from, setFrom] = useState(dayOf(coupon?.validFrom ?? null));
  const [perUser, setPerUser] = useState(String(coupon?.maxPerUser ?? 1));
  const [note, setNote] = useState(coupon?.note ?? '');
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
    // Lo plegado. Un día de inicio que ya estaba y no se tocó tampoco estorba
    const fromChanged = from !== dayOf(coupon?.validFrom ?? null);
    const fromIso = from === '' ? null : startOfDayIso(from);
    if (fromChanged && from !== '' && fromIso === null) found.from = more.errors.from;
    else if (from !== '' && until !== '' && from > until && (fromChanged || untilChanged)) {
      found.from = more.errors.fromAfterUntil;
    }
    const each = Number(perUser.trim());
    if (perUser.trim() === '' || !Number.isInteger(each) || each <= 0) {
      found.perUser = more.errors.perUser;
    }
    const cleanNote = note.trim();
    if (cleanNote.length > NOTE_MAX) found.note = more.errors.note;
    // El apartado puede estar cerrado, así que su error se dice también abajo del formulario
    if (found.from || found.perUser || found.note) found.form = more.errors.check;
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
      if (fromChanged) patch.validFrom = fromIso;
      if (each !== coupon.maxPerUser) patch.maxPerUser = each;
      if (cleanNote !== (coupon.note ?? '')) patch.note = cleanNote === '' ? null : cleanNote;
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
          validFrom: fromIso,
          validUntil: untilIso,
          maxRedemptions: max,
          maxPerUser: each,
          scope,
          productIds,
          subjectIds,
          note: cleanNote === '' ? null : cleanNote,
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
      setFrom('');
      setPerUser('1');
      setNote('');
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
            ? 'lg:grid-cols-[minmax(0,9.5fr)_minmax(0,8fr)_minmax(0,5.5fr)_minmax(0,12fr)]'
            : 'lg:grid-cols-[minmax(0,11fr)_minmax(0,9.5fr)_minmax(0,7fr)_minmax(0,5.5fr)_minmax(0,11fr)]',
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
          // El segundo renglón, menos las dos columnas de los botones
          className="col-span-2 lg:col-[1/-3]"
          panelClassName="col-span-full max-lg:order-none lg:order-last"
          choice={choice}
          onChange={setChoice}
          loadTargets={loadTargets}
          error={errors.targets ?? null}
        />
        <div className="col-span-2 flex flex-wrap gap-2 lg:pt-7">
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
      <Disclosure
        title={more.title}
        summary={more.summary}
        defaultOpen={
          coupon !== undefined && (coupon.maxPerUser !== 1 || (coupon.note ?? '') !== '')
        }
        bodyClassName="grid grid-cols-2 items-start gap-x-5 gap-y-4 lg:grid-cols-[10rem_9.5rem_minmax(0,1fr)]"
      >
        <TextField
          label={more.from}
          hint={more.fromHint}
          error={errors.from ?? null}
          type="date"
          value={from}
          onChange={(event) => {
            setFrom(event.target.value);
          }}
        />
        <TextField
          label={more.perUser}
          hint={more.perUserHint}
          error={errors.perUser ?? null}
          value={perUser}
          inputMode="numeric"
          autoComplete="off"
          onChange={(event) => {
            setPerUser(event.target.value);
          }}
        />
        <TextField
          className="col-span-2 lg:col-span-1"
          label={more.note}
          hint={more.noteHint}
          error={errors.note ?? null}
          value={note}
          maxLength={NOTE_MAX}
          autoComplete="off"
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </Disclosure>
      <p className="m-0 text-sm text-fg-muted">{coupon ? copy.editHint : copy.emptyHint}</p>
      <p role="alert" className="m-0 text-sm text-danger empty:hidden">
        {errors.form}
      </p>
    </form>
  );
}
