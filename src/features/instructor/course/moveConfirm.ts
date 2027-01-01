// Lo que el administrador confirma antes de pasar a otra unidad clases que ya ven los alumnos. Dice si la unidad de destino
// no está publicada, porque entonces nadie las ve, y qué unidades se quedan sin clases que vean los alumnos. Una así se sigue
// vendiendo solo si ella y su curso están publicados. Si no, quien la compró la ve vacía, igual que una escondida. También
// cómo sale una unidad en la lista de destinos
import type { SubjectTree, TreeBlock, TreeLesson } from '@/data/instructor/instructorApi';
import type { MoveConfirm, MoveUnit } from '../MovePanel';
import { text } from '../instructorState';

/** Cómo sale una unidad en la lista de destinos. La que no está publicada lleva su estado, porque nadie ve sus clases */
export const unitOptionOf = (unit: MoveUnit) => ({
  value: unit.id,
  label:
    unit.status === undefined || unit.status === 'published'
      ? unit.title
      : text.move.unitOption(unit.title, text.statuses[unit.status].toLocaleLowerCase('es-MX')),
});

/** Lo que ya ven los alumnos. Cambiarlo de unidad cambia lo que ve quien compró cada unidad */
export const seenByStudents = (lesson: Pick<TreeLesson, 'status'>) =>
  lesson.status !== 'draft' && lesson.status !== 'pending';

/** null si nada de lo que se mueve lo ven los alumnos, y entonces no hay que preguntar */
export function moveConfirmOf(
  tree: Pick<SubjectTree, 'status' | 'blocks'>,
  lessonIds: readonly string[],
  to: MoveUnit,
): MoveConfirm | null {
  const moving = (lesson: TreeLesson) => lessonIds.includes(lesson.id);
  const from = tree.blocks.filter(
    (block) => block.id !== to.id && block.lessons.some((l) => moving(l) && seenByStudents(l)),
  );
  const seen = from.reduce(
    (sum, block) => sum + block.lessons.filter((l) => moving(l) && seenByStudents(l)).length,
    0,
  );
  const [only] = from;
  if (!only) return null;
  const leftEmpty = (block: TreeBlock) =>
    (block.status === 'published' || block.status === 'hidden') &&
    !block.lessons.some((l) => !moving(l) && seenByStudents(l));
  const onSale = (block: TreeBlock) => block.status === 'published' && tree.status === 'published';
  const toUnseen = to.status === 'draft' || to.status === 'pending';
  if (from.length === 1)
    return text.move.publishedConfirm(seen, only.title, to.title, {
      toUnseen,
      emptied: leftEmpty(only) ? (onSale(only) ? 'published' : 'hidden') : null,
    });
  return text.move.publishedConfirmMany(
    seen,
    from.map((block) => block.title),
    to.title,
    {
      toUnseen,
      emptied: from
        .filter(leftEmpty)
        .map((block) => ({ title: block.title, onSale: onSale(block) })),
    },
  );
}
