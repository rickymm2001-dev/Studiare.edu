// Formulario de una pregunta (D1). Cuatro tipos: una correcta, varias correctas, verdadero o falso y completar. La
// forma final la vuelve a revisar la base (quiz_question_valid). Aquí se avisa antes de enviar lo que se ve a
// simple vista. Una etiqueta de sesgo propuesta por la IA lleva su leyenda hasta que el instructor la revisa. En
// pregrado nada propone esas etiquetas todavía, así que su bloque no se pinta. El código se conserva para los
// simuladores, y las etiquetas que ya traiga una pregunta se guardan tal como llegaron
import { useState, type SyntheticEvent } from 'react';
import { isPregradoBuild } from '@/config/audience';
import type { QuestionInput, QuizQuestion } from '@/data/instructor/instructorApi';
import { QUESTION_KINDS, type QuestionKind } from '@/data/instructor/schemas';
import { Button } from '@/ui/components/button';
import { CheckboxField, SelectField, TextAreaField, TextField } from '@/ui/components/field';
import { text } from './instructorState';
import { useUnsavedChanges } from './useUnsavedChanges';

const copy = text.quizzes;

interface DraftOption {
  id: string;
  text: string;
}
interface DraftTag {
  tag: string;
  aiGenerated: boolean;
}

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
}: {
  question: QuizQuestion | null;
  lockKind: boolean;
  heading: string;
  /** Pinta las etiquetas de sesgo que propuso la IA. Apagado en pregrado, donde nada las genera */
  showBias?: boolean;
  onCancel: () => void;
  /** Devuelve el texto de la falla, o null si quedó guardada */
  onSave: (input: QuestionInput) => Promise<string | null>;
}) {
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
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Lo tecleado contra lo que había al abrir. Salir con algo distinto pide confirmación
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
  const [opened] = useState(typed);
  useUnsavedChanges(typed !== opened);

  const choice = kind === 'single' || kind === 'multiple';

  const build = (): QuestionInput | string => {
    if (prompt.trim() === '') return copy.needPrompt;
    const biasTags = tags
      .filter((t) => t.tag.trim() !== '')
      .map((t) => ({ tag: t.tag.trim(), aiGenerated: t.aiGenerated }));
    const base = { kind, prompt: prompt.trim(), explanation: explanation.trim(), biasTags };
    if (choice) {
      const filled = options.filter((o) => o.text.trim() !== '');
      if (filled.length < 2) return copy.needOptions;
      const marked = correct.filter((id) => filled.some((o) => o.id === id));
      if (marked.length === 0) return copy.needCorrect;
      if (kind === 'single' && marked.length !== 1) return copy.needSingle;
      return {
        ...base,
        options: filled.map((o) => ({ id: o.id, text: o.text.trim() })),
        correct: marked,
      };
    }
    if (kind === 'true_false') {
      if (truth === '') return copy.needTrueFalse;
      return { ...base, options: [], correct: [truth] };
    }
    const answers = accepted
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');
    return { ...base, options: [], correct: answers.length === 0 ? null : answers };
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const built = build();
    if (typeof built === 'string') {
      setProblem(built);
      return;
    }
    setProblem(null);
    setBusy(true);
    void onSave(built).then((error) => {
      setBusy(false);
      if (error !== null) setProblem(error);
    });
  };

  return (
    <form
      aria-label={heading}
      className="flex flex-col gap-3 rounded-lg border-[1.5px] border-line-strong p-3"
      onSubmit={submit}
    >
      <p className="text-base font-bold">{heading}</p>
      <SelectField
        label={copy.kindLabel}
        value={kind}
        disabled={lockKind}
        onChange={(event) => {
          setKind(event.target.value as QuestionKind);
        }}
        options={QUESTION_KINDS.map((k) => ({ value: k, label: copy.kinds[k] ?? k }))}
      />
      <TextAreaField
        label={copy.promptLabel}
        value={prompt}
        maxLength={2000}
        onChange={(event) => {
          setPrompt(event.target.value);
        }}
      />
      {choice ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">{copy.optionsLabel}</legend>
          {options.map((option, index) => (
            <div key={option.id} className="flex flex-wrap items-end gap-2">
              <TextField
                label={copy.optionLabel(index + 1)}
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
              <CheckboxField
                label={copy.optionCorrect(index + 1)}
                checked={correct.includes(option.id)}
                onChange={(event) => {
                  setCorrect(
                    event.target.checked
                      ? kind === 'single'
                        ? [option.id]
                        : [...correct, option.id]
                      : correct.filter((id) => id !== option.id),
                  );
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={options.length <= 2}
                aria-label={copy.optionRemove(index + 1)}
                onClick={() => {
                  setOptions(options.filter((o) => o.id !== option.id));
                  setCorrect(correct.filter((id) => id !== option.id));
                }}
              >
                {text.delete}
              </Button>
            </div>
          ))}
          {options.length < 8 ? (
            <div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setOptions([...options, { id: nextOptionId(options), text: '' }]);
                }}
              >
                {copy.optionAdd}
              </Button>
            </div>
          ) : null}
        </fieldset>
      ) : null}
      {kind === 'true_false' ? (
        <fieldset className="flex flex-wrap gap-4">
          <legend className="font-semibold">{copy.trueFalseLabel}</legend>
          {(['true', 'false'] as const).map((value) => (
            <label key={value} className="flex min-h-touch items-center gap-2">
              <input
                type="radio"
                name="truth"
                checked={truth === value}
                onChange={() => {
                  setTruth(value);
                }}
              />
              {value === 'true' ? copy.trueLabel : copy.falseLabel}
            </label>
          ))}
        </fieldset>
      ) : null}
      {kind === 'fill_blank' ? (
        <TextAreaField
          label={copy.acceptedLabel}
          hint={copy.acceptedHint}
          value={accepted}
          onChange={(event) => {
            setAccepted(event.target.value);
          }}
        />
      ) : null}
      <TextAreaField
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
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {copy.saveQuestion}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {copy.cancelEdit}
        </Button>
      </div>
    </form>
  );
}
