// Elegir clases de cualquier unidad y pasarlas juntas a otra. Aquí viven lo elegido, la unidad de destino, la confirmación del
// administrador y en cuál va mientras se mueven. Las casillas están en los renglones y la barra arriba (MoveManyBar)
import { useState } from 'react';
import type { SubjectTree, TreeBlock, TreeLesson } from '@/data/instructor/instructorApi';
import type { MoveConfirm, MoveUnit } from '../MovePanel';
import { text } from '../instructorState';
import { freeToMove, type MoveLessons, type MoveOutcome } from './courseActions';
import { moveConfirmOf } from './moveConfirm';

const copy = text.moveMany;

export type Picking = ReturnType<typeof useMoveMany>;

export function useMoveMany({
  tree,
  units,
  needsApproval,
  busyLessons,
  moveLessons,
}: {
  tree: SubjectTree;
  units: readonly MoveUnit[];
  needsApproval: boolean;
  /** Las clases abiertas con algo sin guardar o un video subiendo. Pasarlas a otra unidad volvería a montar su editor */
  busyLessons: ReadonlySet<string>;
  moveLessons: MoveLessons;
}) {
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [chosenUnit, setChosenUnit] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  // Lo que pasó al mover la última vez. Se dice en la barra mientras no se marque otra clase
  const [result, setResult] = useState<MoveOutcome | null>(null);
  // La confirmación abierta, con lo que dice y lo que se mueve al aceptar. Las dos cosas quedan fijas desde que se abre
  const [asked, setAsked] = useState<{
    said: MoveConfirm;
    unitId: string;
    lessonIds: readonly string[];
  } | null>(null);

  const all = tree.blocks.flatMap((block) => block.lessons.map((lesson) => ({ lesson, block })));
  const free = (lesson: TreeLesson) => freeToMove(lesson, needsApproval);
  const choosable = (lesson: TreeLesson) => free(lesson) && !busyLessons.has(lesson.id);
  const chosen = all.filter(({ lesson }) => picked.includes(lesson.id) && choosable(lesson));
  // Una unidad que se borró mientras tanto ya no es destino
  const target = units.find((unit) => unit.id === chosenUnit);
  const going = target ? chosen.filter(({ block }) => block.id !== target.id) : [];
  const notes = [
    ...(all.some(({ lesson }) => !free(lesson)) ? [text.move.publishedNote] : []),
    ...(all.some(({ lesson }) => free(lesson) && busyLessons.has(lesson.id))
      ? [copy.busyNote]
      : []),
  ];

  const run = (unitId: string, lessonIds: readonly string[], onDone: () => void) => {
    const moving = chosen
      .filter(({ lesson }) => lessonIds.includes(lesson.id))
      .map(({ lesson }) => ({ id: lesson.id, title: lesson.title }));
    const total = moving.length;
    if (total === 0) return;
    setProgress({ done: 0, total });
    void moveLessons(moving, unitId, (done) => {
      setProgress({ done, total });
    }).then((outcome) => {
      setProgress(null);
      setResult(outcome);
      // Sigue abierto para la siguiente tanda. Lo que no se movió se desmarca, salvo que no se haya movido nada
      if (outcome.moved > 0) setPicked([]);
      onDone();
    });
  };

  return {
    /** Las unidades que tienen algo que se pueda elegir, para abrirlas al empezar */
    unitsWithChoices: tree.blocks
      .filter((block) => block.lessons.some(choosable))
      .map((block) => block.id),
    canChoose: all.some(({ lesson }) => choosable(lesson)),
    choosable,
    isPicked: (lesson: TreeLesson) => picked.includes(lesson.id) && choosable(lesson),
    pick: (lessonId: string, on: boolean) => {
      setResult(null);
      setPicked((before) =>
        on
          ? before.includes(lessonId)
            ? before
            : [...before, lessonId]
          : before.filter((id) => id !== lessonId),
      );
    },
    /** Cuántas de la unidad están elegidas y cuántas se pueden elegir */
    unit: (block: TreeBlock) => {
      const able = block.lessons.filter(choosable);
      return {
        able: able.length,
        chosen: able.filter((lesson) => picked.includes(lesson.id)).length,
      };
    },
    pickUnit: (block: TreeBlock, on: boolean) => {
      setResult(null);
      const ids = block.lessons.filter(choosable).map((lesson) => lesson.id);
      setPicked((before) => [...before.filter((id) => !ids.includes(id)), ...(on ? ids : [])]);
    },
    chosen: chosen.length,
    going: going.length,
    target: target?.id ?? '',
    setTarget: setChosenUnit,
    notes,
    progress,
    result,
    asked,
    /** Mueve lo elegido, o pregunta antes si entre eso hay algo que ya ven los alumnos */
    move: (onDone: () => void) => {
      if (!target || going.length === 0 || progress) return;
      const lessonIds = going.map(({ lesson }) => lesson.id);
      const said = needsApproval ? null : moveConfirmOf(tree, lessonIds, target);
      if (said) setAsked({ said, unitId: target.id, lessonIds });
      else run(target.id, lessonIds, onDone);
    },
    confirm: (onDone: () => void) => {
      if (!asked) return;
      setAsked(null);
      run(asked.unitId, asked.lessonIds, onDone);
    },
    cancelConfirm: () => {
      setAsked(null);
    },
    clear: () => {
      setPicked([]);
      setResult(null);
      setAsked(null);
      setChosenUnit('');
    },
  };
}
