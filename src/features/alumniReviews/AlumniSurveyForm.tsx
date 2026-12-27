// La encuesta de exalumnos. Sin cuenta, en una sola pantalla y en el orden que pidió Ricardo: nombre, correo opcional,
// quién dio clase, materias, estrellas, reseña y, antes de enviar, si le interesa Investigación, solo Sí o No. La de un
// solo tutor (teacher, hoy Noé) no pregunta quién dio la clase ni las materias. Manda su clave y todas sus materias, que
// la pantalla ya filtró (hoy solo Fisiología Médica, pedido de Ricardo del 27 de diciembre de 2026). Con Sí el
// correo deja de ser opcional y se pide ahí mismo si faltaba. Valida con las reglas de la base (alumniForm.ts), asocia
// cada error a su pregunta, lleva el foco al primero y deshabilita el botón mientras envía. Con Sí se despliegan ahí mismo
// las preguntas del registro de Investigación, las de /proximamente/investigacion (para qué le interesa, con Otro y su
// texto, y su etapa, opcional), así sus respuestas entran a las cuentas de Encuestas en Administración. Pedido de Ricardo
// del 27 de diciembre de 2026. Solo salen si la base ya las guarda (options.researchQuestions)
import { useId, useRef, useState, type ReactNode, type Ref, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import {
  ALUMNI_BODY_MAX,
  GENERAL_SURVEY_TEACHERS,
  type AlumniFailure,
  type AlumniOptions,
  type AlumniReviewsApi,
  type AlumniTeacher,
  type ResearchOutcome,
  type SurveyTeacher,
} from '@/data/alumniReviews/alumniReviews';
import {
  firstAlumniError,
  validateAlumni,
  type AlumniField,
} from '@/data/alumniReviews/alumniForm';
import {
  WAITLIST_INTERESTS,
  WAITLIST_OTHER_MAX,
  WAITLIST_STAGES,
  type WaitlistInterest,
  type WaitlistStage,
} from '@/data/waitlist/waitlist';
import { cleanName, cleanWaitlistEmail } from '@/data/waitlist/waitlistForm';
import { alumniLaneText, surveyWording } from '@/i18n/lanes/alumniReviews';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { SelectField, TextAreaField, TextField } from '@/ui/components/field';
import { StarPicker } from './Stars';

const text = alumniLaneText.form;

/** Una opción que se marca, del tamaño de un dedo. La marcada cambia de fondo y de borde, además de su casilla */
function Choice({
  type,
  name,
  value,
  label,
  checked,
  invalid,
  inputRef,
  onChange,
}: {
  type: 'checkbox' | 'radio';
  name: string;
  value: string;
  label: string;
  checked: boolean;
  invalid: boolean;
  inputRef?: Ref<HTMLInputElement> | undefined;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      className={cn(
        'flex min-h-12 cursor-pointer items-center gap-3 rounded-md border-[1.5px] px-4 py-2 text-fg transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus',
        checked
          ? 'border-indicator bg-primary-soft font-semibold'
          : 'border-line-strong bg-surface',
      )}
    >
      <input
        ref={inputRef}
        type={type}
        name={name}
        value={value}
        checked={checked}
        aria-invalid={invalid ? true : undefined}
        className="size-5 shrink-0 accent-[var(--color-indicator)] outline-none"
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      {label}
    </label>
  );
}

function Question({
  legend,
  hint,
  error,
  role,
  children,
}: {
  legend: string;
  hint?: string;
  error: string | null;
  role?: 'radiogroup';
  children: ReactNode;
}) {
  const id = useId();
  const described = [hint ? `${id}-ayuda` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(' ');
  return (
    <fieldset
      role={role}
      className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
      aria-describedby={described || undefined}
    >
      <legend className="mb-1 p-0 font-semibold text-fg">{legend}</legend>
      {hint ? (
        <p id={`${id}-ayuda`} className="m-0 -mt-1 text-sm text-fg-muted">
          {hint}
        </p>
      ) : null}
      {children}
      {error ? (
        <p id={`${id}-error`} className="m-0 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

export interface AlumniSurveyFormProps {
  options: AlumniOptions;
  submit: AlumniReviewsApi['submit'];
  onDone: (done: { name: string; research: ResearchOutcome }) => void;
  /** La encuesta de un solo tutor. Sin preguntas de quién dio la clase ni de materias */
  teacher?: SurveyTeacher | undefined;
}

export function AlumniSurveyForm({ options, submit, onDone, teacher }: AlumniSurveyFormProps) {
  const words = surveyWording(teacher);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [teachers, setTeachers] = useState<readonly AlumniTeacher[]>(teacher ? [teacher] : []);
  const [subjectIds, setSubjectIds] = useState<readonly string[]>([]);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [research, setResearch] = useState<boolean | null>(null);
  const [researchInterest, setResearchInterest] = useState<WaitlistInterest | ''>('');
  const [researchInterestOther, setResearchInterestOther] = useState('');
  const [researchStage, setResearchStage] = useState<WaitlistStage | ''>('');
  // Si al decir Sí faltaba el correo, se pide junto a la pregunta y se queda ahí mientras lo escribe
  const [emailBelow, setEmailBelow] = useState(false);
  const [consent, setConsent] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<AlumniFailure | null>(null);
  const groupName = useId();
  const consentId = useId();

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const emailBelowRef = useRef<HTMLInputElement>(null);
  const teachersRef = useRef<HTMLInputElement>(null);
  const subjectsRef = useRef<HTMLInputElement>(null);
  const ratingRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const researchRef = useRef<HTMLInputElement>(null);
  const researchInterestRef = useRef<HTMLInputElement>(null);
  const researchOtherRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);

  const researchAsked = options.researchOpen;
  const offer = options.researchDiscountPct > 0;
  // Las preguntas del registro se despliegan con Sí, si la base ya las guarda
  const researchQuestions = researchAsked && options.researchQuestions;
  const answersShown = researchQuestions && research === true;
  // Con tutor, sus materias van todas. options ya trae solo las suyas
  const chosenSubjects = teacher ? options.subjects.map((subject) => subject.id) : subjectIds;
  const values = {
    name,
    email,
    teachers,
    subjectIds: chosenSubjects,
    rating,
    body,
    research,
    researchAsked,
    researchQuestions,
    researchInterest,
    researchInterestOther,
    consent,
  };
  const errors = attempted ? validateAlumni(values) : {};
  const errorText = (field: AlumniField) => {
    const code = errors[field];
    return code === undefined ? null : text.errors[code];
  };
  const asksBelow = research === true && emailBelow;

  const toggle = <T,>(list: readonly T[], item: T, on: boolean): T[] =>
    on ? [...list.filter((other) => other !== item), item] : list.filter((other) => other !== item);

  const send = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    setAttempted(true);
    const first = firstAlumniError(validateAlumni(values));
    if (first !== null) {
      const target = {
        name: nameRef,
        email: asksBelow ? emailBelowRef : emailRef,
        teachers: teachersRef,
        subjects: subjectsRef,
        rating: ratingRef,
        body: bodyRef,
        research: researchRef,
        researchInterest: researchInterestRef,
        researchInterestOther: researchOtherRef,
        consent: consentRef,
      }[first];
      target.current?.focus();
      return;
    }
    setSending(true);
    setFailure(null);
    const result = await submit({
      name: cleanName(name),
      email: cleanWaitlistEmail(email),
      teachers: teacher
        ? [teacher]
        : GENERAL_SURVEY_TEACHERS.filter((general) => teachers.includes(general)),
      subjectIds: options.subjects
        .filter((subject) => chosenSubjects.includes(subject.id))
        .map((subject) => subject.id),
      rating,
      body: body.trim(),
      research: researchAsked && research === true,
      researchAnswers:
        answersShown && researchInterest !== ''
          ? {
              interest: researchInterest,
              interestOther: researchInterest === 'other' ? researchInterestOther.trim() : '',
              stage: researchStage === '' ? null : researchStage,
            }
          : null,
      consent,
      privacyVersion: PRIVACY_NOTICE_VERSION,
    });
    setSending(false);
    if (result.ok) onDone({ name: cleanName(name), research: result.research });
    else setFailure(result.reason);
  };

  const consentError = errorText('consent');
  return (
    <form
      noValidate
      onSubmit={(event) => void send(event)}
      aria-label={words.formTitle}
      className="flex flex-col gap-7"
    >
      <TextField
        ref={nameRef}
        label={text.name}
        hint={text.nameHint}
        name="name"
        autoComplete="name"
        aria-required
        maxLength={160}
        value={name}
        error={errorText('name')}
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
      <TextField
        ref={emailRef}
        label={text.email}
        hint={text.emailHint}
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        maxLength={300}
        value={email}
        error={asksBelow ? null : errorText('email')}
        onChange={(event) => {
          setEmail(event.target.value);
        }}
      />
      {teacher ? null : (
        <Question legend={text.teachers} hint={text.teachersHint} error={errorText('teachers')}>
          <div className="grid gap-2 sm:grid-cols-2">
            {GENERAL_SURVEY_TEACHERS.map((general, index) => (
              <Choice
                key={general}
                type="checkbox"
                name="teachers"
                value={general}
                label={alumniLaneText.teachers[general]}
                checked={teachers.includes(general)}
                invalid={errors.teachers !== undefined}
                inputRef={index === 0 ? teachersRef : undefined}
                onChange={(on) => {
                  setTeachers(toggle(teachers, general, on));
                }}
              />
            ))}
          </div>
        </Question>
      )}
      {teacher ? null : (
        <Question legend={text.subjects} hint={text.subjectsHint} error={errorText('subjects')}>
          <div className="grid gap-2 sm:grid-cols-2">
            {options.subjects.map((subject, index) => (
              <Choice
                key={subject.id}
                type="checkbox"
                name="subjects"
                value={subject.id}
                label={subject.title}
                checked={subjectIds.includes(subject.id)}
                invalid={errors.subjects !== undefined}
                inputRef={index === 0 ? subjectsRef : undefined}
                onChange={(on) => {
                  setSubjectIds(toggle(subjectIds, subject.id, on));
                }}
              />
            ))}
          </div>
        </Question>
      )}
      <Question role="radiogroup" legend={words.rating} error={errorText('rating')}>
        <StarPicker
          name={`${groupName}-estrellas`}
          value={rating}
          onChange={setRating}
          invalid={errors.rating !== undefined}
          firstRef={ratingRef}
        />
      </Question>
      <TextAreaField
        ref={bodyRef}
        label={text.body}
        hint={text.bodyHint(Math.max(ALUMNI_BODY_MAX - body.trim().length, 0))}
        placeholder={words.bodyPlaceholder}
        name="body"
        aria-required
        maxLength={ALUMNI_BODY_MAX}
        value={body}
        error={errorText('body')}
        onChange={(event) => {
          setBody(event.target.value);
        }}
      />
      {researchAsked ? (
        <section
          aria-labelledby={`${groupName}-investigacion`}
          className="flex flex-col gap-4 rounded-lg bg-primary-soft p-5"
        >
          <div className="flex flex-col gap-1">
            <h2 id={`${groupName}-investigacion`} className="m-0 text-xl font-bold text-heading">
              {text.researchTitle}
            </h2>
            <p className="m-0 text-fg">
              {offer ? text.researchOffer(options.researchDiscountPct) : text.researchNoOffer}
            </p>
          </div>
          <Question role="radiogroup" legend={text.research} error={errorText('research')}>
            <div className="grid grid-cols-2 gap-2">
              {[true, false].map((answer) => (
                <Choice
                  key={String(answer)}
                  type="radio"
                  name="research"
                  value={answer ? 'yes' : 'no'}
                  label={answer ? text.researchYes : text.researchNo}
                  checked={research === answer}
                  invalid={errors.research !== undefined}
                  inputRef={answer ? researchRef : undefined}
                  onChange={() => {
                    setResearch(answer);
                    setEmailBelow(answer && (emailBelow || email.trim() === ''));
                  }}
                />
              ))}
            </div>
          </Question>
          {asksBelow ? (
            <TextField
              ref={emailBelowRef}
              label={offer ? text.researchEmail : text.researchEmailNoOffer}
              name="research_email"
              type="email"
              autoComplete="email"
              inputMode="email"
              aria-required
              maxLength={300}
              value={email}
              error={errorText('email')}
              onChange={(event) => {
                setEmail(event.target.value);
              }}
            />
          ) : null}
          {answersShown ? (
            <>
              <Question
                role="radiogroup"
                legend={waitlistLaneText.form.interestLegend}
                error={errorText('researchInterest')}
              >
                <div className="grid gap-2 sm:grid-cols-2">
                  {WAITLIST_INTERESTS.map((value, index) => (
                    <Choice
                      key={value}
                      type="radio"
                      name="research_interest"
                      value={value}
                      label={waitlistLaneText.interests[value]}
                      checked={researchInterest === value}
                      invalid={errors.researchInterest !== undefined}
                      inputRef={index === 0 ? researchInterestRef : undefined}
                      onChange={() => {
                        setResearchInterest(value);
                      }}
                    />
                  ))}
                </div>
              </Question>
              {researchInterest === 'other' ? (
                <TextField
                  ref={researchOtherRef}
                  label={waitlistLaneText.form.interestOther}
                  name="research_interest_other"
                  maxLength={WAITLIST_OTHER_MAX + 50}
                  value={researchInterestOther}
                  error={errorText('researchInterestOther')}
                  onChange={(event) => {
                    setResearchInterestOther(event.target.value);
                  }}
                />
              ) : null}
              <SelectField
                label={waitlistLaneText.form.stage}
                name="research_stage"
                value={researchStage}
                options={[
                  { value: '', label: waitlistLaneText.form.stageEmpty },
                  ...WAITLIST_STAGES.map((value) => ({
                    value,
                    label: waitlistLaneText.stages[value],
                  })),
                ]}
                onChange={(event) => {
                  setResearchStage(
                    WAITLIST_STAGES.find((value) => value === event.target.value) ?? '',
                  );
                }}
              />
            </>
          ) : null}
        </section>
      ) : null}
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
            aria-describedby={consentError ? `${consentId}-error` : `${consentId}-aviso`}
            className="mt-1 size-5 shrink-0 accent-[var(--color-indicator)]"
            onChange={(event) => {
              setConsent(event.target.checked);
            }}
          />
          <div className="flex flex-col">
            <label htmlFor={consentId} className="font-semibold text-fg">
              {text.consent}
            </label>
            <p id={`${consentId}-aviso`} className="m-0 text-sm text-fg-muted">
              {text.privacyLead}{' '}
              <Link
                to={screenPath('privacyNotice')}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                {text.privacyLink}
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
      {Object.keys(errors).length > 0 ? (
        <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {text.errorSummary}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {text.failures[failure]}
        </p>
      ) : null}
      <Button
        type="submit"
        size="lg"
        disabled={sending}
        aria-busy={sending}
        className="w-full sm:w-auto sm:self-start"
      >
        {sending ? text.sending : text.submit}
      </Button>
    </form>
  );
}
