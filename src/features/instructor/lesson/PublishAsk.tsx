// Pregunta antes de publicar o enviar algo que tiene cambios sin guardar. Sin esto se publicaba lo guardado y lo recién escrito se
// quedaba afuera sin decirlo. Dos salidas claras, guardar y publicar o publicar lo que ya estaba, y cancelar
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { text } from '../instructorState';

export function PublishAsk({
  open,
  body,
  keeps,
  warning,
  saveLabel,
  skipLabel,
  onSave,
  onSkip,
  onCancel,
}: {
  open: boolean;
  /** Qué está sin guardar */
  body: string;
  /** Qué pasa con eso si no se guarda */
  keeps: string;
  /** Algo más que conviene saber antes de seguir, para no preguntar dos veces */
  warning?: string | undefined;
  saveLabel: string;
  skipLabel: string;
  onSave: () => void;
  onSkip: () => void;
  onCancel: () => void;
}) {
  const button = 'max-sm:w-full';
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      size="md"
      title={text.unsaved.title}
      description={body}
      closeLabel={text.cancel}
      footer={
        <>
          <Button variant="ghost" className={button} onClick={onCancel}>
            {text.cancel}
          </Button>
          <Button variant="secondary" className={button} onClick={onSkip}>
            {skipLabel}
          </Button>
          <Button className={button} onClick={onSave}>
            {saveLabel}
          </Button>
        </>
      }
    >
      <p className="m-0 text-sm text-fg-muted">{keeps}</p>
      {warning === undefined ? null : (
        <p className="m-0 rounded-md bg-warning-soft p-3 text-sm text-fg">{warning}</p>
      )}
    </Dialog>
  );
}
