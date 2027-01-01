// @vitest-environment jsdom
// El formulario de una pregunta. Cada tipo con su forma de marcar la correcta, lo que no deja guardar y lo que pasa después de
// guardar. Y las etiquetas de sesgo. El apartado sale solo cuando la pregunta ya trae etiquetas,
// nadie puede agregar una y lo que no se toca se guarda igual. En pregrado nada propone esas etiquetas, así que el
// apartado no se pinta, pero las que ya traiga una pregunta se conservan al guardar. Las preguntas son de relleno
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import type { QuestionInput, QuizQuestion } from '@/data/instructor/instructorApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { QuestionForm } from './QuestionForm';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const copy = panelsLaneText.instructor.quizzes;

const QUESTION: QuizQuestion = {
  id: '55555555-5555-4555-8555-555555555555',
  kind: 'single',
  prompt: 'Pregunta de relleno',
  options: [
    { id: 'o1', text: 'Uno' },
    { id: 'o2', text: 'Dos' },
  ],
  correct: ['o1'],
  explanation: '',
  biasTags: [],
};
const TAGS = [
  { tag: 'Anclaje', aiGenerated: true },
  { tag: 'Cierre prematuro', aiGenerated: false },
];

/** showBias true es la audiencia con simuladores. Con build decide la construcción, que en las pruebas es pregrado */
function open(question: QuizQuestion | null, showBias: boolean | 'build' = true) {
  const onSave = vi.fn((_input: QuestionInput) => Promise.resolve<string | null>(null));
  render(
    <QuestionForm
      question={question}
      lockKind={false}
      heading="Editando"
      {...(showBias === 'build' ? {} : { showBias })}
      onCancel={vi.fn()}
      onSave={onSave}
    />,
  );
  return onSave;
}

async function save(onSave: ReturnType<typeof open>) {
  await userEvent.click(screen.getByRole('button', { name: copy.saveQuestion }));
  await waitFor(() => {
    expect(onSave).toHaveBeenCalledTimes(1);
  });
  return onSave.mock.calls[0]?.[0];
}

const kind = (name: string) => screen.getByRole('radio', { name: copy.kinds[name] as string });
const correct = (place: number) => screen.getByLabelText(copy.optionCorrect(place));

describe('el formulario de una pregunta', () => {
  it('de una correcta deja marcar solo una, y de varias todas las que sean', async () => {
    const onSave = open(QUESTION);
    expect(correct(1)).toBeChecked();
    await userEvent.click(correct(2));
    expect(correct(1)).not.toBeChecked();
    await userEvent.click(kind('multiple'));
    await userEvent.click(correct(1));
    expect(correct(1)).toBeChecked();
    expect(correct(2)).toBeChecked();
    // Al regresar a una no se adivina cuál se queda
    await userEvent.click(kind('single'));
    expect(correct(1)).not.toBeChecked();
    expect(correct(2)).not.toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: copy.saveQuestion }));
    expect(screen.getByRole('alert')).toHaveTextContent(copy.needCorrect);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('lo que falta se dice junto a su campo, con el foco en él, y se quita al corregirlo', async () => {
    const onSave = open(QUESTION);
    const prompt = screen.getByLabelText(copy.promptLabel);
    const saveIt = () => userEvent.click(screen.getByRole('button', { name: copy.saveQuestion }));
    await userEvent.clear(prompt);
    await saveIt();
    expect(prompt).toBeInvalid();
    expect(prompt).toHaveAccessibleDescription(copy.needPrompt);
    await waitFor(() => {
      expect(prompt).toHaveFocus();
    });
    await userEvent.type(prompt, 'Pregunta');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(prompt).toBeValid();
    // Con las opciones, el foco va a la primera vacía
    await userEvent.clear(screen.getByLabelText(copy.optionLabel(2)));
    await saveIt();
    expect(
      screen.getByRole('group', { name: new RegExp(copy.optionsLabel) }),
    ).toHaveAccessibleDescription(copy.needOptions);
    await waitFor(() => {
      expect(screen.getByLabelText(copy.optionLabel(2))).toHaveFocus();
    });
    expect(onSave).not.toHaveBeenCalled();
  });

  it('agregar y quitar opciones conserva lo escrito, y nunca quedan menos de dos', async () => {
    const onSave = open(QUESTION);
    expect(screen.getByRole('button', { name: copy.optionRemove(1) })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: copy.optionAdd }));
    await userEvent.type(screen.getByLabelText(copy.optionLabel(3)), 'Tres');
    await userEvent.click(screen.getByRole('button', { name: copy.optionRemove(2) }));
    expect((await save(onSave))?.options.map((one) => one.text)).toEqual(['Uno', 'Tres']);
  });

  it('después de guardar lo guardado es el punto de partida, y descartar solo sale con cambios', async () => {
    const onSave = open(QUESTION);
    const discard = () => screen.queryByRole('button', { name: copy.cancelEdit });
    expect(discard()).toBeNull();
    await userEvent.type(screen.getByLabelText(copy.promptLabel), ' corregida');
    expect(discard()).toBeVisible();
    await save(onSave);
    await waitFor(() => {
      expect(discard()).toBeNull();
    });
    expect(screen.getByLabelText(copy.promptLabel)).toHaveValue('Pregunta de relleno corregida');
  });
});

const section = () => screen.queryByRole('group', { name: copy.biasLabel });

describe('etiquetas de sesgo de una pregunta', () => {
  it('una pregunta sin etiquetas no muestra el apartado ni un botón para agregar, y se guarda sin ellas', async () => {
    const onSave = open(QUESTION);
    expect(section()).toBeNull();
    expect(screen.queryByRole('button', { name: /etiqueta/i })).toBeNull();
    expect((await save(onSave))?.biasTags).toEqual([]);
  });

  it('una pregunta nueva tampoco lo muestra', () => {
    open(null);
    expect(section()).toBeNull();
    expect(screen.queryByRole('button', { name: /etiqueta/i })).toBeNull();
  });

  it('con etiquetas las muestra, marca las de la IA y guardar sin tocarlas las conserva tal cual', async () => {
    const onSave = open({ ...QUESTION, biasTags: TAGS });
    expect(section()).toBeVisible();
    expect(screen.getByLabelText(copy.biasTagLabel(1))).toHaveValue('Anclaje');
    expect(screen.getByLabelText(copy.biasTagLabel(2))).toHaveValue('Cierre prematuro');
    expect(screen.getAllByText(copy.biasAi)).toHaveLength(1);
    expect((await save(onSave))?.biasTags).toEqual(TAGS);
  });

  it('cambiar el tipo de la pregunta no pierde sus etiquetas', async () => {
    const onSave = open({ ...QUESTION, biasTags: TAGS });
    await userEvent.click(kind('true_false'));
    await userEvent.click(screen.getByLabelText(copy.trueLabel));
    const input = await save(onSave);
    expect(input).toMatchObject({ kind: 'true_false', correct: ['true'], biasTags: TAGS });
  });

  it('revisar una etiqueta de la IA le quita la marca', async () => {
    const onSave = open({ ...QUESTION, biasTags: TAGS });
    await userEvent.click(screen.getByLabelText(copy.biasReviewed(1)));
    expect(screen.queryByText(copy.biasAi)).toBeNull();
    expect((await save(onSave))?.biasTags).toEqual([
      { tag: 'Anclaje', aiGenerated: false },
      { tag: 'Cierre prematuro', aiGenerated: false },
    ]);
  });

  it('quitar la última etiqueta cierra el apartado y la pregunta se guarda sin ella', async () => {
    const onSave = open({ ...QUESTION, biasTags: TAGS.slice(0, 1) });
    await userEvent.click(screen.getByRole('button', { name: copy.biasRemove(1) }));
    expect(section()).toBeNull();
    expect((await save(onSave))?.biasTags).toEqual([]);
  });

  it('en pregrado el apartado no se pinta aunque la pregunta traiga etiquetas, y guardar las conserva', async () => {
    expect(isPregradoBuild()).toBe(true);
    const onSave = open({ ...QUESTION, biasTags: TAGS }, 'build');
    expect(section()).toBeNull();
    expect(screen.queryByText(copy.biasAi)).toBeNull();
    expect(screen.queryByLabelText(copy.biasTagLabel(1))).toBeNull();
    expect((await save(onSave))?.biasTags).toEqual(TAGS);
  });
});
