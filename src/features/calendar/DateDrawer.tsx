// El cajón para editar una fecha, o para agregarla con todas las opciones. El pie se queda fijo, así Guardar siempre se ve
import { CalendarDays } from 'lucide-react';
import { useId } from 'react';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { Button } from '@/ui/components/button';
import { SideDrawer } from '@/ui/components/side-drawer';
import { DateForm, type DateFormProps } from './DateQuickAdd';
import { usePanelFocus } from './panelAnchor';

const formText = studentDatesText.calendar.form;

export function DateDrawer({
  isNew,
  onClose,
  busy,
  canSave,
  ...form
}: DateFormProps & { isNew: boolean; onClose: () => void }) {
  const id = useId();
  const focus = usePanelFocus();
  return (
    <SideDrawer
      open
      onClose={onClose}
      title={isNew ? formText.newTitle : formText.editTitle}
      icon={CalendarDays}
      closeLabel={calendarDatesText.detail.close}
      onCloseAutoFocus={focus.onCloseAutoFocus}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            {formText.cancel}
          </Button>
          <Button type="submit" form={id} disabled={!canSave || busy} aria-busy={busy}>
            {busy ? formText.saving : formText.save}
          </Button>
        </div>
      }
    >
      <DateForm {...form} id={id} compact={false} />
    </SideDrawer>
  );
}
