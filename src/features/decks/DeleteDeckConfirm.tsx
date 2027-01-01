// La pregunta antes de eliminar un mazo propio. Dice si adentro hay apuntes, porque sus tarjetas también se van
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';

export function DeleteDeckConfirm({
  name,
  outlines,
  onConfirm,
  onCancel,
}: {
  name: string;
  /** Cuántos apuntes del alumno viven en el mazo o en los de adentro */
  outlines: number;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{t.decks.confirmDelete(name)}</p>
      {outlines > 0 ? (
        <p className="text-sm text-warning">{t.decks.confirmDeleteOutlines(outlines)}</p>
      ) : null}
      <div className="flex gap-2">
        <Button size="sm" variant="danger" onClick={onConfirm}>
          {t.decks.confirmDeleteYes}
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          {t.decks.confirmDeleteNo}
        </Button>
      </div>
    </div>
  );
}
