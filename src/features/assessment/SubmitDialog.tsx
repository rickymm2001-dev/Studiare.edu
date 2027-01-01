// La confirmación antes de enviar un intento. Dice cuántas preguntas faltan y que ya no se podrá cambiar nada
import { assessmentText } from '@/i18n/lanes/assessment';
import { ConfirmDialog } from '@/ui/components/dialog';

const text = assessmentText.confirm;

export function SubmitDialog({
  open,
  unanswered,
  title = text.title,
  confirmLabel = assessmentText.summary.submit,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  /** Cuántas preguntas siguen sin responder */
  unanswered: number;
  title?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      title={title}
      body={text.body(unanswered)}
      confirmLabel={confirmLabel}
      cancelLabel={text.cancel}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
