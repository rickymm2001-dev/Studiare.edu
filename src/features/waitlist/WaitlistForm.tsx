// El formulario del registro anticipado. Sin cuenta y sin pago. Valida en el navegador con las mismas reglas de la base
// (src/data/waitlist/waitlistForm.ts), asocia cada error a su campo con aria, lleva el foco al primer error, deshabilita
// el botón mientras envía y, al terminar, dice lo mismo exista ya el correo o no. Con sesión, nombre y correo ya
// van llenos. El código de invitación se lee al enviar, sin cambiarlo. Pide nombre, correo, motivo de interés y,
// si la persona quiere, su etapa. El semestre, la universidad y la especialidad no se piden y viajan vacíos
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import {
  WAITLIST_INTERESTS,
  WAITLIST_OTHER_MAX,
  WAITLIST_STAGES,
  type JoinWaitlistFailure,
  type WaitlistInterest,
  type WaitlistStage,
} from '@/data/waitlist/waitlist';
import {
  cleanName,
  cleanWaitlistEmail,
  firstInvalidField,
  validateWaitlist,
  type WaitlistField,
} from '@/data/waitlist/waitlistForm';
import { storePath } from '@/features/store/paths';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { defaultJoinWaitlist, readArrivalCode, type JoinWaitlist } from './loaders';

const text = waitlistLaneText;
const form = text.form;

export interface WaitlistFormProps {
  slug: string;
  join?: JoinWaitlist;
  readCode?: () => Promise<string | null>;
  /** Nombre y correo de la cuenta con sesión, para dejarlos llenos */
  prefill?: { name: string; email: string };
  /** El curso todavía anuncia descuento. Al terminar se avisa que el código llega por correo */
  codeByEmail?: boolean;
}

type Status =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'done' }
  | { kind: 'failed'; reason: JoinWaitlistFailure };

export function WaitlistForm({
  slug,
  join = defaultJoinWaitlist,
  readCode = readArrivalCode,
  prefill = { name: '', email: '' },
  codeByEmail = false,
}: WaitlistFormProps) {
  // null es que la persona no ha escrito nada, y entonces se ve lo que llegó de la cuenta
  const [editedName, setEditedName] = useState<string | null>(null);
  const [editedEmail, setEditedEmail] = useState<string | null>(null);
  const [interest, setInterest] = useState<WaitlistInterest | ''>('');
  const [interestOther, setInterestOther] = useState('');
  const [stage, setStage] = useState<WaitlistStage | ''>('');
  const [consent, setConsent] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const name = editedName ?? prefill.name;
  const email = editedEmail ?? prefill.email;

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const firstRadioRef = useRef<HTMLInputElement>(null);
  const otherRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const interestId = useId();
  const consentId = useId();

  const values = {
    name,
    email,
    interest,
    interestOther,
    consent,
  };
  const errors = attempted ? validateWaitlist(values) : {};
  const errorText = (field: WaitlistField) => {
    const code = errors[field];
    return code === undefined ? null : form.errors[code];
  };

  const focusField = (field: WaitlistField) => {
    const target = {
      name: nameRef,
      email: emailRef,
      interest: firstRadioRef,
      interestOther: otherRef,
      // El formulario ya no pide universidad ni especialidad, así que estos errores no ocurren
      university: nameRef,
      specialtyOther: nameRef,
      consent: consentRef,
    }[field];
    target.current?.focus();
  };

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status.kind === 'sending') return;
    setAttempted(true);
    const found = validateWaitlist(values);
    const first = firstInvalidField(found);
    if (first !== null) {
      focusField(first);
      return;
    }
    if (interest === '') return;
    setStatus({ kind: 'sending' });
    const referralCode = await readCode().catch(() => null);
    const result = await join(slug, {
      name: cleanName(name),
      email: cleanWaitlistEmail(email),
      interest,
      interestOther: interest === 'other' ? interestOther.trim() : '',
      stage: stage === '' ? null : stage,
      // El semestre, la universidad y la especialidad ya no se piden
      semester: null,
      university: '',
      specialty: null,
      specialtyOther: '',
      consent,
      privacyVersion: PRIVACY_NOTICE_VERSION,
      referralCode,
    });
    if (result.ok) {
      setStatus({ kind: 'done' });
      return;
    }
    setStatus({ kind: 'failed', reason: result.reason });
  };

  // El foco pasa al mensaje de éxito cuando reemplaza al formulario
  useEffect(() => {
    if (status.kind === 'done') doneRef.current?.focus();
  }, [status.kind]);

  if (status.kind === 'done') {
    return (
      <div
        ref={doneRef}
        tabIndex={-1}
        role="status"
        className="flex flex-col gap-2 rounded-lg bg-primary-soft p-5 outline-none"
      >
        <h2 className="m-0 text-lg font-bold text-heading">{text.done.title}</h2>
        <p className="m-0 text-fg">{text.done.body}</p>
        {codeByEmail ? <p className="m-0 text-fg">{text.done.codeNote}</p> : null}
        {/* Sin este botón el registro terminaba en una pantalla sin salida */}
        <Button asChild variant="light" className="mt-1 self-start">
          <Link to={storePath}>{text.done.seeCourses}</Link>
        </Button>
      </div>
    );
  }

  const sending = status.kind === 'sending';
  const interestError = errorText('interest');
  const consentError = errorText('consent');
  const shownErrors = Object.keys(errors).length > 0;

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      aria-label={form.title}
      className="flex flex-col gap-5"
    >
      {shownErrors ? (
        <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {form.errorSummary}
        </p>
      ) : null}
      <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
        <TextField
          ref={nameRef}
          label={form.name}
          name="name"
          autoComplete="name"
          aria-required
          maxLength={240}
          value={name}
          error={errorText('name')}
          onChange={(event) => {
            setEditedName(event.target.value);
          }}
        />
        <TextField
          ref={emailRef}
          label={form.email}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          aria-required
          maxLength={300}
          value={email}
          error={errorText('email')}
          onChange={(event) => {
            setEditedEmail(event.target.value);
          }}
        />
      </div>
      <fieldset
        className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
        aria-describedby={interestError ? `${interestId}-error` : undefined}
        aria-required
      >
        <legend className="mb-1 p-0 font-semibold text-fg">{form.interestLegend}</legend>
        <div className="flex flex-wrap gap-2">
          {WAITLIST_INTERESTS.map((value, index) => (
            <label
              key={value}
              className="press relative inline-flex min-h-touch cursor-pointer items-center rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold text-fg hover:border-indicator has-[:checked]:border-indicator has-[:checked]:bg-primary-soft has-[:checked]:text-heading has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
            >
              <input
                ref={index === 0 ? firstRadioRef : undefined}
                type="radio"
                name="interest"
                value={value}
                checked={interest === value}
                aria-invalid={interestError ? true : undefined}
                className="sr-only"
                onChange={() => {
                  setInterest(value);
                }}
              />
              {text.interests[value]}
            </label>
          ))}
        </div>
        {interestError ? (
          <p id={`${interestId}-error`} className="m-0 text-sm text-danger">
            {interestError}
          </p>
        ) : null}
      </fieldset>
      {interest === 'other' ? (
        <TextField
          ref={otherRef}
          label={form.interestOther}
          name="interest_other"
          maxLength={WAITLIST_OTHER_MAX + 50}
          value={interestOther}
          error={errorText('interestOther')}
          onChange={(event) => {
            setInterestOther(event.target.value);
          }}
        />
      ) : null}
      <SelectField
        label={form.stage}
        name="stage"
        value={stage}
        options={[
          { value: '', label: form.stageEmpty },
          ...WAITLIST_STAGES.map((value) => ({ value, label: text.stages[value] })),
        ]}
        onChange={(event) => {
          setStage(WAITLIST_STAGES.find((value) => value === event.target.value) ?? '');
        }}
      />
      <div className="flex flex-col gap-1">
        <div className="flex items-start gap-3">
          <input
            ref={consentRef}
            id={consentId}
            type="checkbox"
            name="consent"
            checked={consent}
            aria-required
            aria-invalid={consentError ? true : undefined}
            aria-describedby={consentError ? `${consentId}-error` : `${consentId}-privacy`}
            className="mt-1 size-5 shrink-0 accent-[var(--color-indicator)]"
            onChange={(event) => {
              setConsent(event.target.checked);
            }}
          />
          <div className="flex flex-col">
            <label htmlFor={consentId} className="font-semibold text-fg">
              {form.consent}
            </label>
            <p id={`${consentId}-privacy`} className="m-0 text-sm text-fg-muted">
              {form.privacyLead}{' '}
              <Link
                to={screenPath('privacyNotice')}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                {form.privacyLink}
              </Link>
              .
            </p>
          </div>
        </div>
        {consentError ? (
          <p id={`${consentId}-error`} className="m-0 text-sm text-danger">
            {consentError}
          </p>
        ) : null}
      </div>
      {status.kind === 'failed' ? (
        <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {form.failures[status.reason]}
        </p>
      ) : null}
      <Button type="submit" disabled={sending} aria-busy={sending} className="self-start">
        {sending ? form.sending : form.submit}
      </Button>
    </form>
  );
}
