// Formulario de una pregunta (D1). Cuatro tipos: una correcta, varias correctas, verdadero o falso y completar. La
// forma final la vuelve a revisar la base (quiz_question_valid). Aquí se avisa antes de enviar lo que se ve a
// simple vista. Guardar no lo cierra. Lo guardado pasa a ser el punto de partida y se puede seguir corrigiendo. Una etiqueta de sesgo propuesta por la IA lleva su leyenda hasta que el instructor la revisa. En
// pregrado nada propone esas etiquetas todavía, así que su bloque no se pinta. El código se conserva para los
// simuladores, y las etiquetas que ya traiga una pregunta se guardan tal como llegaron
import { Check, Plus, X } from 'lucide-react';
import { useId, useImperativeHandle, useRef, useState, type Ref, type SyntheticEvent } from 'react';
import { isPregradoBuild } from '@/config/audience';
import type { QuestionInput, QuizQuestion } from '@/data/instructor/instructorApi';
import { QUESTION_KINDS, type QuestionKind } from '@/data/instructor/schemas';
import { Button } from '@/ui/components/button';
import { CheckboxField, CheckboxInput, TextAreaField, TextField } from '@/ui/components/field';
import { segmentedItem } from '@/ui/components/segmented-classes';
import { cn } from '@/ui/cn';
import { afterDialog } from './course/courseActions';
import { text } from './instructorState';
import { useUnsavedChanges } from './useUnsavedChanges';

const copy = text.quizzes;
/** Lo que se marca se ve rodeado al llegar con el teclado, porque su círculo va escondido */
const focusInside =
  'cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus';

/** Guarda la pregunta desde afuera del formulario, por ejemplo al publicar. true es que quedó guardada */
export type SaveQuestion = () => Promise<boolean>;

interface DraftOption {
  id: string;
  text: string;
}
interface DraftTag {
  tag: string;
  aiGenerated: boolean;
}

/** Lo que falta se dice junto a su campo, y el foco va a ese campo. server es lo que contestó el servidor al guardar */
type ProblemAt = 'prompt' | 'options' | 'correct' | 'truth' | 'server';

/** Empieza de dos renglones y crece con lo escrito, para no recorrer de más ni leer por una ventana */
const GROWS = '[&_textarea]:field-sizing-content [&_textarea]:max-h-96 [&_textarea]:min-h-18';

const nextOptionId = (options: readonly DraftOption[]): string => {
  let n = options.length + 1;
  while (options.some((o) => o.id === `o${String(n)}`)) n += 1;
  return `o${String(n)}`;
};

export function QuestionForm({
  question,
  lockKind,
  heading,
  showBias = !isPregradoBuild(),
  onCancel,
  onSave,
  saveRef,
}: {
  /** null es una nueva */
  question: QuizQuestion | null;
  lockKind: boolean;
  heading: string;
  /** Pinta las etiquetas de sesgo que propuso la IA. Apagado en pregrado, donde nada las genera */
  showBias?: boolean;
  /** Tira lo escrito. Sin esto no hay a dónde regresar, como en la primera pregunta de un cuestionario */
  onCancel?: (() => void) | undefined;
  /** Devuelve el texto de la falla, o null si quedó guardada. another es que después sigue otra nueva */
  onSave: (input: QuestionInput, another: boolean) => Promise<string | null>;
  saveRef?: Ref<SaveQuestion> | undefined;
}) {
  const names = useId();
  const [kind, setKind] = useState<QuestionKind>(question?.kind ?? 'single');
  const [prompt, setPrompt] = useState(question?.prompt ?? '');
  const [options, setOptions] = useState<DraftOption[]>(
    question && question.options.length > 0
      ? question.options.map((o) => ({ ...o }))
      : [
          { id: 'o1', text: '' },
          { id: 'o2', text: '' },
        ],
  );
  const [correct, setCorrect] = useState<string[]>(
    question && (question.kind === 'single' || question.kind === 'multiple')
      ? (question.correct ?? [])
      : [],
  );
  const [truth, setTruth] = useState<'true' | 'false' | ''>(
    question?.kind === 'true_false' && question.correct?.[0]
      ? (question.correct[0] as 'true' | 'false')
      : '',
  );
  const [accepted, setAccepted] = useState(
    question?.kind === 'fill_blank' ? (question.correct ?? []).join('\n') : '',
  );
  const [explanation, setExplanation] = useState(question?.explanation ?? '');
  const [tags, setTags] = useState<DraftTag[]>(question?.biasTags.map((b) => ({ ...b })) ?? []);
  const form = useRef<HTMLFormElement>(null);
  const [failed, setFailed] = useState<{ at: ProblemAt; text: string; typed: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // Lo tecleado contra lo último guardado. Salir con algo distinto pide confirmación
  const typed = JSON.stringify([
    kind,
    prompt,
    options,
    correct,
    truth,
    accepted,
    explanation,
    tags,
  ]);
  const [saved, setSaved] = useState(typed);
  const dirty = typed !== saved;
  useUnsavedChanges(dirty);

  // En cuanto se corrige algo, el aviso de lo que faltaba se va
  const problem = failed?.typed === typed ? failed : null;
  const problemAt = (...places: ProblemAt[]) =>
    problem && places.includes(problem.at) ? problem.text : null;

  const choice = kind === 'single' || kind === 'multiple';

  const build = (): QuestionInput | { at: ProblemAt; text: string } => {
    if (prompt.trim() === '') return { at: 'prompt', text: copy.needPrompt };
    const biasTags = tags
      .filter((t) => t.tag.trim() !== '')
      .map((t) => ({ tag: t.tag.trim(), aiGenerated: t.aiGenerated }));
    const base = { kind, prompt: prompt.trim(), explanation: explanation.trim(), biasTags };
    if (choice) {
      const filled = options.filter((o) => o.text.trim() !== '');
      if (filled.length < 2) return { at: 'options', text: copy.needOptions };
      const marked = correct.filter((id) => filled.some((o) => o.id === id));
      if (marked.length === 0) return { at: 'correct', text: copy.needCorrect };
      if (kind === 'single' && marked.length !== 1) return { at: 'correct', text: copy.needSingle };
      return {
        ...base,
        options: filled.map((o) => ({ id: o.id, text: o.text.trim() })),
        correct: marked,
      };
    }
    if (kind === 'true_false') {
      if (truth === '') return { at: 'truth', text: copy.needTrueFalse };
      return { ...base, options: [], correct: [truth] };
    }
    const answers = accepted
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');
    return { ...base, options: [], correct: answers.length === 0 ? null : answers };
  };

  /** El primer campo que hay que corregir. Puede estar muy arriba del botón de guardar */
  const focusProblem = (at: ProblemAt) => {
    afterDialog(() => {
      const fields = [
        ...(form.current?.querySelectorAll<HTMLInputElement>(`[data-falta="${at}"]`) ?? []),
      ];
      (fields.find((field) => field.value.trim() === '') ?? fields[0])?.focus();
    });
  };
  const save = async (another: boolean): Promise<boolean> => {
    if (busy) return false;
    const built = build();
    if ('at' in built) {
      setFailed({ ...built, typed });
      focusProblem(built.at);
      return false;
    }
    setFailed(null);
    setBusy(true);
    const error = await onSave(built, another);
    setBusy(false);
    if (error === null) setSaved(typed);
    else setFailed({ at: 'server', text: error, typed });
    return error === null;
  };
  useImperativeHandle(saveRef, () => () => save(false));
  const pickKind = (next: QuestionKind) => {
    // De varias a una no se adivina cuál se queda, así que se marca otra vez
    if (next === 'single' && correct.length > 1) setCorrect([]);
    setKind(next);
  };

  return (
    <form
      ref={form}
      aria-label={heading}
      className="flex min-w-0 flex-col gap-5"
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        void save(false);
      }}
    >
      <h2 className="m-0 text-lg font-bold text-heading">{heading}</h2>
      <fieldset className="min-w-0" disabled={lockKind}>
        <legend className="mb-1.5 text-base font-semibold">{copy.kindLabel}</legend>
        <div className="inline-flex max-w-full flex-wrap gap-1 rounded-[1.5rem] bg-muted p-1 max-sm:grid max-sm:grid-cols-2">
          {QUESTION_KINDS.map((k) => (
            <label
              key={k}
              className={segmentedItem(
                kind === k,
                cn(
                  'pointer-coarse:min-h-touch max-sm:px-2 max-sm:text-center max-sm:leading-tight',
                  lockKind ? (kind === k ? '' : 'opacity-60') : focusInside,
                ),
              )}
            >
              <input
                type="radio"
                name={`${names}-tipo`}
                className="sr-only"
                checked={kind === k}
                onChange={() => {
                  pickKind(k);
                }}
              />
              {copy.kinds[k] ?? k}
            </label>
          ))}
        </div>
        {lockKind ? <p className="m-0 mt-1.5 text-sm text-fg-muted">{copy.lockedKind}</p> : null}
      </fieldset>
      <TextAreaField
        className={GROWS}
        label={copy.promptLabel}
        value={prompt}
        maxLength={2000}
        rows={2}
        data-falta="prompt"
        error={problemAt('prompt')}
        onChange={(event) => {
          setPrompt(event.target.value);
        }}
      />
      {choice ? (
        <fieldset
          className="min-w-0"
          aria-describedby={problemAt('options', 'correct') ? `${names}-opciones` : undefined}
        >
          <legend className="mb-1.5 flex w-full flex-wrap items-baseline justify-between gap-x-4 text-base font-semibold">
            {copy.optionsLabel}{' '}
            <span className="text-sm font-normal text-fg-muted">
              {kind === 'single' ? copy.markOne : copy.markSeveral}
            </span>
          </legend>
          <div className="flex flex-col gap-2">
            {options.map((option, index) => {
              const right = correct.includes(option.id);
              const mark = {
                checked: right,
                'data-falta': 'correct',
                'aria-label': copy.optionCorrect(index + 1),
                onChange: () => {
                  setCorrect(
                    kind === 'single'
                      ? [option.id]
                      : right
                        ? correct.filter((id) => id !== option.id)
                        : [...correct, option.id],
                  );
                },
              };
              return (
                <div
                  key={option.id}
                  className={cn(
                    'flex items-center gap-1 rounded-md border pr-1 transition-colors duration-(--enarm-t-fast)',
                    right ? 'border-success bg-success-soft' : 'border-line',
                  )}
                >
                  <label className="grid size-touch shrink-0 cursor-pointer place-items-center">
                    {kind === 'single' ? (
                      <input
                        type="radio"
                        name={`${names}-correcta`}
                        className="size-5 accent-indicator"
                        {...mark}
                      />
                    ) : (
                      <CheckboxInput {...mark} />
                    )}
                  </label>
                  <TextField
                    className="min-w-0 flex-1 [&_input]:border-transparent [&_input]:bg-transparent [&_input]:px-2"
                    labelHidden
                    label={copy.optionLabel(index + 1)}
                    placeholder={copy.optionLabel(index + 1)}
                    data-falta="options"
                    value={option.text}
                    maxLength={500}
                    onChange={(event) => {
                      setOptions(
                        options.map((o) =>
                          o.id === option.id ? { ...o, text: event.target.value } : o,
                        ),
                      );
                    }}
                  />
                  {right ? (
                    <span
                      aria-hidden
                      className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-success"
                    >
                      <Check className="size-4" />
                      <span className="max-sm:hidden">{copy.correctMark}</span>
                    </span>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-fg-muted [&_svg]:size-4"
                    disabled={options.length <= 2}
                    aria-label={copy.optionRemove(index + 1)}
                    onClick={() => {
                      setOptions(options.filter((o) => o.id !== option.id));
                      setCorrect(correct.filter((id) => id !== option.id));
                    }}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              );
            })}
            {problemAt('options', 'correct') ? (
              <p id={`${names}-opciones`} role="alert" className="m-0 text-sm text-danger">
                {problemAt('options', 'correct')}
              </p>
            ) : null}
            {options.length < 8 ? (
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="px-3 text-primary-ink pointer-coarse:min-h-touch [&_svg]:size-4"
                  onClick={() => {
                    setOptions([...options, { id: nextOptionId(options), text: '' }]);
                  }}
                >
                  <Plus aria-hidden />
                  {copy.optionAdd}
                </Button>
              </div>
            ) : null}
          </div>
        </fieldset>
      ) : null}
      {kind === 'true_false' ? (
        <fieldset
          className="min-w-0"
          aria-describedby={problemAt('truth') ? `${names}-verdad-falta` : undefined}
        >
          <legend className="mb-1.5 text-base font-semibold">{copy.trueFalseLabel}</legend>
          <div className="grid max-w-md grid-cols-2 gap-2">
            {(['true', 'false'] as const).map((value) => (
              <label
                key={value}
                className={cn(
                  'flex min-h-12 items-center gap-2.5 rounded-md border px-3 font-semibold transition-colors duration-(--enarm-t-fast)',
                  focusInside,
                  truth === value
                    ? 'border-success bg-success-soft'
                    : 'border-line hover:border-line-strong',
                )}
              >
                <input
                  type="radio"
                  name={`${names}-verdad`}
                  data-falta="truth"
                  className="size-5 shrink-0 accent-indicator outline-none"
                  checked={truth === value}
                  onChange={() => {
                    setTruth(value);
                  }}
                />
                {value === 'true' ? copy.trueLabel : copy.falseLabel}
              </label>
            ))}
          </div>
          {problemAt('truth') ? (
            <p id={`${names}-verdad-falta`} role="alert" className="m-0 mt-1.5 text-sm text-danger">
              {problemAt('truth')}
            </p>
          ) : null}
        </fieldset>
      ) : null}
      {kind === 'fill_blank' ? (
        <TextAreaField
          className={GROWS}
          label={copy.acceptedLabel}
          hint={copy.acceptedHint}
          value={accepted}
          onChange={(event) => {
            setAccepted(event.target.value);
          }}
        />
      ) : null}
      <TextAreaField
        className={GROWS}
        label={copy.explanationLabel}
        hint={copy.explanationHint}
        value={explanation}
        maxLength={4000}
        onChange={(event) => {
          setExplanation(event.target.value);
        }}
      />
      {/* Solo cuando la IA ya propuso una etiqueta, para que el instructor la corrija */}
      {showBias && tags.length > 0 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">{copy.biasLabel}</legend>
          <p className="text-sm text-fg-muted">{copy.biasHint}</p>
          {tags.map((tag, index) => (
            <div key={index} className="flex flex-wrap items-end gap-2">
              <TextField
                label={copy.biasTagLabel(index + 1)}
                value={tag.tag}
                maxLength={80}
                onChange={(event) => {
                  setTags(
                    tags.map((t, i) => (i === index ? { ...t, tag: event.target.value } : t)),
                  );
                }}
              />
              {tag.aiGenerated ? (
                <>
                  <span className="rounded-full bg-sim px-2 py-1 text-xs font-semibold text-sim-fg">
                    {copy.biasAi}
                  </span>
                  <CheckboxField
                    label={copy.biasReviewed(index + 1)}
                    checked={false}
                    onChange={() => {
                      setTags(tags.map((t, i) => (i === index ? { ...t, aiGenerated: false } : t)));
                    }}
                  />
                </>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={copy.biasRemove(index + 1)}
                onClick={() => {
                  setTags(tags.filter((_, i) => i !== index));
                }}
              >
                {text.delete}
              </Button>
            </div>
          ))}
        </fieldset>
      ) : null}
      {problemAt('server') ? (
        <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {problemAt('server')}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {/* Sin nada que guardar no compite con publicar */}
        <Button
          type="submit"
          variant={dirty || question === null ? 'primary' : 'tint'}
          disabled={busy}
        >
          {busy ? text.saving : copy.saveQuestion}
        </Button>
        {dirty || question === null ? (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              void save(true);
            }}
          >
            {copy.saveAndNew}
          </Button>
        ) : null}
        {onCancel && (dirty || question === null) ? (
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            {question === null ? copy.cancelNew : copy.cancelEdit}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
