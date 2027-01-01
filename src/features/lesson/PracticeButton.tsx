// Practicar N, el botón que abre las tarjetas de la clase dentro de su panel. N son las que de verdad van a salir, sin las
// suspendidas ni las borradas. Se cuenta aquí y no en los apuntes, así una tarjeta nueva solo vuelve a pintar este botón
import { Layers } from 'lucide-react';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { isLive } from '@/data/schemas/decks';
import { errorOwnerKey } from '@/data/usecases/errorCards';
import { lessonStudyIds, type LessonContext } from '@/data/usecases/lessonStudy';
import { suspendedCardIds } from '@/engines/suspension';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';

const text = lessonStudyPanelText.practice;

export function PracticeButton({
  userId,
  context,
  onOpen,
  className,
}: {
  userId: string;
  /** Debe ser estable entre pinturas */
  context: LessonContext;
  onOpen: () => void;
  className?: string;
}) {
  const { repos } = useDataApi();
  const loaded = useLiveData(async () => {
    const ids = lessonStudyIds(await errorOwnerKey({ repos }, userId), context);
    const notes = (await repos.notes.listAllByDeck(ids.lessonDeckId)).filter(isLive);
    if (notes.length === 0) return 0;
    const [cards, events] = await Promise.all([
      repos.cards.listAllForNotes(notes.map((note) => note.id)),
      repos.events.query({ userId, types: ['cards_suspended', 'cards_unsuspended'] }),
    ]);
    const suspended = suspendedCardIds(events);
    return cards.filter(
      (card) => isLive(card) && card.deckId === ids.lessonDeckId && !suspended.has(card.id),
    ).length;
  }, [repos, userId, context]);
  const count = loaded ?? 0;
  // Mientras se cuentan no se dice que no hay
  const label =
    loaded === undefined ? text.open : count > 0 ? text.openLabel(count) : text.openNone;
  return (
    <Button
      type="button"
      variant="light"
      size="sm"
      disabled={count === 0}
      aria-label={label}
      title={label}
      className={cn('gap-1.5 px-3 tabular-nums [&_svg]:size-4', className)}
      onClick={onOpen}
    >
      <Layers aria-hidden />
      {count > 0 ? text.openCount(count) : text.open}
    </Button>
  );
}
