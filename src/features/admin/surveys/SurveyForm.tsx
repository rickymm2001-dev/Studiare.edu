// Crear o editar una encuesta sobre un próximo curso. El descuento y las condiciones los teclea el admin. La validación que
// cuenta es la de la base (admin_create_upcoming y admin_update_upcoming) y su mensaje en español se muestra tal cual
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import type { UpcomingSurvey, UpcomingSurveyInput } from '@/data/admin/upcoming/types';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import { failureOf, failureText } from '../courseAdminState';

const copy = waitlistLaneText.admin.surveyForm;

type Errors = Partial<Record<'title' | 'code' | 'pct' | 'days' | 'limit' | 'form', string>>;

/** Un entero tecleado, o null si no lo es o se sale del rango. Vacío vale cero */
function readInt(raw: string, min: number, max: number): number | null {
  const value = Number(raw.trim() === '' ? '0' : raw.trim());
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

export function SurveyForm({
  survey,
  save,
  onDone,
  onCancel,
}: {
  /** La que se edita. Sin ella, el formulario crea una */
  survey?: UpcomingSurvey;
  save: (input: UpcomingSurveyInput) => Promise<CourseAdminResult<unknown>>;
  onDone: (title: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(survey?.title ?? '');
  const [blurb, setBlurb] = useState(survey?.blurb ?? '');
  const [terms, setTerms] = useState(survey?.terms ?? '');
  const [code, setCode] = useState(survey?.couponCode ?? '');
  const [pct, setPct] = useState(survey ? String(survey.discountPct) : '');
  const [days, setDays] = useState(survey ? String(survey.discountDays) : '');
  const [limit, setLimit] = useState(survey?.codeLimit ? String(survey.codeLimit) : '');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLFormElement>(null);

  // En una pantalla angosta se abre debajo de toda la lista. Se lleva a la vista con el foco, y al cerrarse lo regresa
  useEffect(() => {
    const before = document.activeElement;
    const form = box.current;
    form?.focus({ preventScroll: true });
    // jsdom no lo trae
    if (form && 'scrollIntoView' in form) form.scrollIntoView({ block: 'nearest' });
    return () => {
      const lost = document.activeElement === null || document.activeElement === document.body;
      if (lost && before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;
    const found: Errors = {};
    const cleanTitle = title.trim();
    const cleanCode = code.trim().toUpperCase();
    const discountPct = readInt(pct, cleanCode === '' ? 0 : 1, cleanCode === '' ? 100 : 99);
    const discountDays = readInt(days, 0, 365);
    const codeLimit = limit.trim() === '' ? null : readInt(limit, 1, 100_000);
    if (cleanTitle === '') found.title = copy.errors.title;
    if (discountPct === null)
      found.pct = cleanCode === '' ? copy.errors.pct : copy.errors.pctWithCode;
    if (discountDays === null) found.days = copy.errors.days;
    if (limit.trim() !== '' && codeLimit === null) found.limit = copy.errors.limit;
    setErrors(found);
    if (Object.keys(found).length > 0 || discountPct === null || discountDays === null) return;
    setBusy(true);
    const result = await save({
      title: cleanTitle,
      blurb: blurb.trim(),
      terms: terms.trim(),
      couponCode: cleanCode,
      discountPct,
      discountDays,
      codeLimit,
    });
    setBusy(false);
    if (result.ok) onDone(cleanTitle);
    else setErrors({ form: failureText(failureOf(result)) });
  };

  return (
    <form
      ref={box}
      tabIndex={-1}
      aria-label={survey ? copy.editTitle(survey.title) : copy.newTitle}
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex scroll-mt-32 flex-col gap-4 rounded-lg border-[1.5px] border-line-strong bg-panel p-4"
    >
      <h3 className="m-0 text-base font-bold">
        {survey ? copy.editTitle(survey.title) : copy.newTitle}
      </h3>
      <TextField
        label={copy.title}
        error={errors.title ?? null}
        value={title}
        maxLength={120}
        autoComplete="off"
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      <TextAreaField
        label={copy.blurb}
        hint={copy.blurbHint}
        rows={2}
        maxLength={400}
        value={blurb}
        onChange={(event) => {
          setBlurb(event.target.value);
        }}
      />
      <div className="grid grid-cols-2 items-start gap-4 lg:grid-cols-4">
        <TextField
          className="col-span-2 lg:col-span-1"
          label={copy.code}
          hint={copy.codeHint}
          error={errors.code ?? null}
          value={code}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(event) => {
            setCode(event.target.value.toUpperCase());
          }}
        />
        <TextField
          label={copy.pct}
          hint={copy.pctHint}
          error={errors.pct ?? null}
          value={pct}
          inputMode="numeric"
          autoComplete="off"
          onChange={(event) => {
            setPct(event.target.value);
          }}
        />
        <TextField
          label={copy.days}
          hint={copy.daysHint}
          error={errors.days ?? null}
          value={days}
          inputMode="numeric"
          autoComplete="off"
          onChange={(event) => {
            setDays(event.target.value);
          }}
        />
        <TextField
          className="col-span-2 lg:col-span-1"
          label={copy.limit}
          hint={copy.limitHint}
          error={errors.limit ?? null}
          value={limit}
          inputMode="numeric"
          autoComplete="off"
          onChange={(event) => {
            setLimit(event.target.value);
          }}
        />
      </div>
      <TextAreaField
        label={copy.terms}
        hint={copy.termsHint}
        rows={3}
        maxLength={1000}
        value={terms}
        onChange={(event) => {
          setTerms(event.target.value);
        }}
      />
      <p role="alert" className="m-0 text-sm text-danger empty:hidden">
        {errors.form}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? copy.saving : copy.save}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}
