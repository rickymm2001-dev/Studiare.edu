// Antes de enviar o publicar una clase que no tiene un video listo ni archivos. Avisa y deja seguir, porque con un cuestionario
// publicado sí se puede. Lo usan la página del curso y la de la clase
import { ConfirmDialog } from '@/ui/components/dialog';
import { text } from '../instructorState';
import { bareLessonSaid } from './statusSaid';

const copy = text.bareLesson;

export function BareLessonAsk({
  open,
  title,
  sends,
  onWay,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  /** El nombre de la clase */
  title: string;
  /** Va a aprobación. Si no, se publica directo */
  sends: boolean;
  /** Su video se está subiendo o procesando */
  onWay: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      title={copy.title(sends)}
      body={bareLessonSaid(title, sends, onWay)}
      confirmLabel={copy.confirm(sends)}
      cancelLabel={text.cancel}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
