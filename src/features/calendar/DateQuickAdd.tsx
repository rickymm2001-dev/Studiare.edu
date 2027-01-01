// El alta rápida, junto al día que se tocó. Trae lo que casi siempre hace falta. La nota y los campos con más aire están en
// Más opciones, que abre el cajón con lo mismo que ya se escribió. Sus dos botones se quedan fijos abajo
import { useEffect, useId, useRef, type ReactNode, type SyntheticEvent } from 'react';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { Button } from '@/ui/components/button';
import { DateFields, type DateFieldsProps } from './DateFields';
import { FloatingPanel, type FloatingPanelProps } from './FloatingPanel';

const text = calendarDatesText.form;
const formText = studentDatesText.calendar.form;

/** Lo que comparten el alta rápida y el cajón */
export interface DateFormProps {
  fields: Omit<DateFieldsProps, 'compact' | 'close'>;
  /** Cuántas veces se intentó guardar con algo por corregir. Cada vez el foco va al primer campo con error */
  attempts: number;
  /** Lo que contestó el servidor y no es de un campo */
  error: string | null;
  busy: boolean;
  canSave: boolean;
  onSave: () => void;
}

/** El formulario, sin sus botones, que lo mandan por su id. Lleva el foco a lo que falta cuando no se pudo guardar */
export function DateForm({
  id,
  fields,
  attempts,
  error,
  compact,
  close = null,
  onSave,
}: Pick<DateFormProps, 'fields' | 'attempts' | 'error' | 'onSave'> & {
  id: string;
  compact: boolean;
  close?: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (attempts === 0) return;
    const field = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (field) {
      field.focus();
      return;
    }
    // Lo que no es de un campo se dice al final, y con el pie fijo podría quedar fuera de la vista. jsdom no lo trae
    const said = form.current?.querySelector('[role="alert"]');
    if (said && 'scrollIntoView' in said) said.scrollIntoView({ block: 'nearest' });
  }, [attempts]);
  return (
    <form
      ref={form}
      id={id}
      noValidate
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        onSave();
      }}
      className="flex flex-col gap-4"
    >
      <DateFields {...fields} compact={compact} close={close} />
      {error === null ? null : (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

export function DateQuickAdd({
  panel,
  onMore,
  busy,
  canSave,
  ...form
}: DateFormProps & { panel: FloatingPanelProps; onMore: () => void }) {
  const id = useId();
  return (
    <FloatingPanel
      {...panel}
      label={formText.newTitle}
      footer={
        <>
          <Button type="button" variant="link" className="mr-auto px-0" onClick={onMore}>
            {text.more}
          </Button>
          <Button type="submit" form={id} disabled={!canSave || busy} aria-busy={busy}>
            {busy ? formText.saving : text.save}
          </Button>
        </>
      }
    >
      {(close) => <DateForm {...form} id={id} compact close={close} />}
    </FloatingPanel>
  );
}
