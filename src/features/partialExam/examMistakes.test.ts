// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { ExamResult } from '@/data/catalog/partialExam';
import { countMistakes, mistakesByLesson } from './examMistakes';
import { EXAM_DRAFT_PREFIX, clearExamDraft, readExamDraft, writeExamDraft } from './examDraft';

const L1 = '10000000-0000-4000-8000-000000000001';
const L2 = '10000000-0000-4000-8000-000000000002';
const block = { id: 'b1', title: 'Renal', subjectTitle: 'Fisiología' };

const result: Pick<ExamResult, 'review' | 'byLesson'> = {
  byLesson: [
    { lessonId: L2, title: 'Túbulo', position: 2, correct: 0, graded: 1 },
    { lessonId: L1, title: 'Glomérulo', position: 1, correct: 1, graded: 3 },
  ],
  review: [
    {
      questionId: 'q1',
      lessonId: L1,
      kind: 'single',
      prompt: '¿Cuál filtra?',
      options: [
        { id: 'a', text: 'Glomérulo' },
        { id: 'b', text: 'Asa' },
      ],
      status: 'incorrect',
      answer: 'b',
      correct: ['a'],
      explanation: 'Porque filtra.',
    },
    {
      questionId: 'q2',
      lessonId: L1,
      kind: 'single',
      prompt: 'Bien',
      options: [{ id: 'a', text: 'Sí' }],
      status: 'correct',
      answer: 'a',
      correct: ['a'],
      explanation: '',
    },
    {
      questionId: 'q3',
      lessonId: L1,
      kind: 'true_false',
      prompt: 'Sin contestar',
      options: [
        { id: 'true', text: 'Verdadero' },
        { id: 'false', text: 'Falso' },
      ],
      status: 'unanswered',
      answer: null,
      correct: ['true'],
      explanation: '',
    },
    {
      questionId: 'q4',
      lessonId: L2,
      kind: 'fill_blank',
      prompt: 'Completa',
      options: [],
      status: 'incorrect',
      answer: 'otra',
      correct: ['Núcleo'],
      explanation: '',
    },
  ],
};

describe('fallas del simulador por clase', () => {
  it('agrupa las fallas por clase, en el orden de las clases, con su contexto', () => {
    const groups = mistakesByLesson(result, block);
    expect(groups.map((group) => group.context)).toEqual([
      {
        lessonId: L1,
        blockId: 'b1',
        courseTitle: 'Renal',
        lessonTitle: 'Glomérulo',
        subjectName: 'Fisiología',
      },
      {
        lessonId: L2,
        blockId: 'b1',
        courseTitle: 'Renal',
        lessonTitle: 'Túbulo',
        subjectName: 'Fisiología',
      },
    ]);
    expect(groups[0]?.mistakes.map((mistake) => mistake.questionId)).toEqual(['q1', 'q3']);
    expect(groups[0]?.mistakes[0]).toMatchObject({
      correctText: 'A. Glomérulo',
      explanation: 'Porque filtra.',
    });
    expect(groups[1]?.mistakes[0]).toMatchObject({ correctText: 'Núcleo', options: [] });
    expect(countMistakes(groups)).toBe(3);
  });

  it('sin fallas no hay grupos', () => {
    expect(mistakesByLesson({ byLesson: result.byLesson, review: [] }, block)).toEqual([]);
  });
});

describe('borrador del simulador en el navegador', () => {
  const questions = [
    { id: 'q1', lessonId: L1, kind: 'single' as const, prompt: '', options: [] },
    { id: 'q2', lessonId: L1, kind: 'multiple' as const, prompt: '', options: [] },
  ];

  it('guarda, lee y borra lo contestado por intento', () => {
    const storage = window.localStorage;
    writeExamDraft('att', { answers: { q1: 'a', q2: ['a', 'b'] }, flagged: ['q2'] }, storage);
    expect(readExamDraft('att', questions, storage)).toEqual({
      answers: { q1: 'a', q2: ['a', 'b'] },
      flagged: ['q2'],
    });
    clearExamDraft('att', storage);
    expect(readExamDraft('att', questions, storage)).toEqual({ answers: {}, flagged: [] });
  });

  it('descarta lo que no es de las preguntas del intento o no tiene forma de respuesta', () => {
    const storage = window.localStorage;
    storage.setItem(
      `${EXAM_DRAFT_PREFIX}raro`,
      JSON.stringify({ answers: { q1: 5, q2: ['a'], ajena: 'x' }, flagged: ['ajena', 'q1', 3] }),
    );
    expect(readExamDraft('raro', questions, storage)).toEqual({
      answers: { q2: ['a'] },
      flagged: ['q1'],
    });
    storage.setItem(`${EXAM_DRAFT_PREFIX}roto`, '{no es json');
    expect(readExamDraft('roto', questions, storage)).toEqual({ answers: {}, flagged: [] });
    expect(readExamDraft('nada', questions, null)).toEqual({ answers: {}, flagged: [] });
  });
});
