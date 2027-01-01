// El alta rápida, junto al día que se tocó. Trae lo que casi siempre hace falta. La nota y los campos con más aire están en
// Más opciones, que abre el cajón con lo mismo que ya se escribió
import { useEffect, useRef, type ReactNode, type SyntheticEvent } from 'react';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { Button } from '@/ui/components/button';
import { DateFields, type DateFieldsProps } from './DateFields';

const text = calendarDatesText.form;
const formText = studentDatesText.calendar.form;

/** Lo que comparten el alta rápida y el cajón */
export interface DateFormProps {
  fields: Omit<DateFieldsProps, 'compact'>;
  /** Cuántas veces se intentó guardar con algo por corregir. Cada vez el foco va al primer campo con error */
  attempts: number;
  /** Lo que contestó el servidor y no es de un campo */
  error: string | null;
  busy: boolean;
  canSave: boolean;
  onSave: () => void;
}

/** El formulario, sin sus botones. Lleva el foco a lo que falta cuando no se pudo guardar */
export function DateForm({
  id,
  fields,
  attempts,
  error,
  compact,
  onSave,
  children,
}: Pick<DateFormProps, 'fields' | 'attempts' | 'error' | 'onSave'> & {
  id?: string;
  compact: boolean;
  children?: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (attempts === 0) return;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempts]);
  return (
    <form
      ref={form}
      {...(id === undefined ? {} : { id })}
      noValidate
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        onSave();
      }}
      className="flex flex-col gap-4"
    >
      <DateFields {...fields} compact={compact} />
      {error === null ? null : (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {children}
    </form>
  );
}

export function DateQuickAdd({
  onMore,
  busy,
  canSave,
  ...form
}: DateFormProps & { onMore: () => void }) {
  return (
    <DateForm {...form} compact>
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="link" className="px-0" onClick={onMore}>
          {text.more}
        </Button>
        <Button type="submit" disabled={!canSave || busy} aria-busy={busy}>
          {busy ? formText.saving : text.save}
        </Button>
      </div>
    </DateForm>
  );
}
