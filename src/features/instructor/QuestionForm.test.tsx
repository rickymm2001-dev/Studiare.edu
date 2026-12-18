// @vitest-environment jsdom
// Las etiquetas de sesgo en el formulario de una pregunta. El apartado sale solo cuando la pregunta ya trae etiquetas,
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
    await userEvent.selectOptions(screen.getByLabelText(copy.kindLabel), 'true_false');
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
