// Campos de formulario accesibles con etiqueta visible, ayuda y error asociados (4.8). De 48 px con
// radio de 12 px y borde de 1.5 px, como los de la bienvenida del diseño (D-150).
import { Check, ChevronDown } from 'lucide-react';
import { Fragment, useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/ui/cn';

export const fieldControl =
  'min-h-12 w-full rounded-md border-[1.5px] border-line-strong bg-surface px-4 text-base text-fg placeholder:text-fg-muted focus-visible:border-indicator focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50';

export interface FieldShell {
  label: string;
  hint?: string;
  /** Clases extra de la ayuda, por ejemplo para partir el nombre largo de un archivo que no trae espacios */
  hintClassName?: string;
  error?: string | null;
  className?: string;
  /**
   * La etiqueta solo para el lector de pantalla, cuando el encabezado de una columna de tabla ya dice
   * qué es el campo. Sigue siendo la etiqueta del control
   */
  labelHidden?: boolean;
  /**
   * Ids de otros textos que también describen el campo y viven fuera de él, como un aviso debajo del renglón. Se suman a
   * la ayuda y al error
   */
  describedBy?: string | undefined;
}

export function FieldShellView({
  id,
  label,
  hint,
  hintClassName,
  error,
  className,
  labelHidden = false,
  describedBy: also,
  children,
}: FieldShell & { id: string; children: (describedBy: string | undefined) => ReactNode }) {
  const hintId = hint ? `${id}-ayuda` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId, also].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={id} className={labelHidden ? 'sr-only' : 'text-base font-semibold text-fg'}>
        {label}
      </label>
      {children(describedBy)}
      {hint ? (
        <p id={hintId} className={cn('text-sm text-fg-muted', hintClassName)}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function TextField({
  label,
  hint,
  hintClassName,
  error,
  className,
  labelHidden = false,
  describedBy,
  icon,
  iconButton,
  ...props
}: FieldShell &
  Omit<ComponentProps<'input'>, 'className'> & {
    /** Adorno dentro del campo, a la izquierda, como la lupa de un buscador */
    icon?: ReactNode;
    /** Un botón en el lugar del adorno, como la lupa que manda la búsqueda */
    iconButton?: ReactNode;
  }) {
  const id = useId();
  return (
    <FieldShellView
      id={id}
      label={label}
      hint={hint}
      hintClassName={hintClassName}
      error={error}
      className={className}
      labelHidden={labelHidden}
      describedBy={describedBy}
    >
      {(describedBy) => {
        const input = (
          <input
            id={id}
            className={cn(fieldControl, icon && 'pl-10', iconButton && 'pl-11')}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            {...props}
          />
        );
        if (iconButton) {
          return (
            <div className="relative">
              <span className="absolute top-1/2 left-1 flex -translate-y-1/2">{iconButton}</span>
              {input}
            </div>
          );
        }
        return icon ? (
          <div className="relative">
            <span
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-fg-muted [&_svg]:size-4"
            >
              {icon}
            </span>
            {input}
          </div>
        ) : (
          input
        );
      }}
    </FieldShellView>
  );
}

export function TextAreaField({
  label,
  hint,
  hintClassName,
  error,
  className,
  labelHidden = false,
  describedBy,
  compact = false,
  ...props
}: FieldShell &
  Omit<ComponentProps<'textarea'>, 'className'> & {
    /** Empieza de un renglón y crece al escribir, para una nota junto a sus botones */
    compact?: boolean;
  }) {
  const id = useId();
  return (
    <FieldShellView
      id={id}
      label={label}
      hint={hint}
      hintClassName={hintClassName}
      error={error}
      className={className}
      labelHidden={labelHidden}
      describedBy={describedBy}
    >
      {(describedBy) => (
        <textarea
          id={id}
          className={cn(
            fieldControl,
            compact
              ? 'field-sizing-content max-h-48 resize-none py-2.5'
              : 'min-h-24 py-2 leading-relaxed',
          )}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...props}
        />
      )}
    </FieldShellView>
  );
}

interface SelectOption {
  value: string;
  label: string;
  /** Las opciones seguidas con el mismo grupo van juntas bajo su nombre, con optgroup */
  group?: string;
}

/** Junta las opciones seguidas que comparten grupo. Las que no tienen grupo quedan sueltas */
function groupOptions(options: readonly SelectOption[]) {
  const blocks: { group: string | undefined; options: SelectOption[] }[] = [];
  for (const option of options) {
    const last = blocks.at(-1);
    if (last && option.group !== undefined && last.group === option.group) {
      last.options.push(option);
    } else {
      blocks.push({ group: option.group, options: [option] });
    }
  }
  return blocks;
}

export function SelectField({
  label,
  hint,
  error,
  className,
  labelHidden,
  options,
  describedBy,
  ...props
}: FieldShell &
  Omit<ComponentProps<'select'>, 'className'> & {
    options: readonly SelectOption[];
  }) {
  const id = useId();
  const optionOf = (option: SelectOption) => (
    <option key={option.value} value={option.value}>
      {option.label}
    </option>
  );
  return (
    <FieldShellView
      id={id}
      label={label}
      hint={hint}
      error={error}
      className={className}
      describedBy={describedBy}
      {...(labelHidden === undefined ? {} : { labelHidden })}
    >
      {(describedBy) => (
        // La flecha propia, con el mismo margen que el texto. La del navegador queda pegada al borde
        <div className="relative">
          <select
            id={id}
            className={cn(fieldControl, 'appearance-none pr-10')}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            {...props}
          >
            {groupOptions(options).map((block, index) =>
              block.group === undefined ? (
                <Fragment key={`sueltas-${String(index)}`}>{block.options.map(optionOf)}</Fragment>
              ) : (
                <optgroup key={`grupo-${String(index)}`} label={block.group}>
                  {block.options.map(optionOf)}
                </optgroup>
              ),
            )}
          </select>
          <ChevronDown
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-fg-muted"
          />
        </div>
      )}
    </FieldShellView>
  );
}

/**
 * La casilla sola. Sin marcar lleva el fondo y el borde del tema, que en oscuro el navegador la pinta blanca. Con el dedo se
 * toca en 44 por 36 px sin cambiar el dibujo. No llega a 44 de alto para no quitarle toques a la de arriba en una lista
 */
export function CheckboxInput({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <span className={cn('relative grid size-5 shrink-0 place-items-center', className)}>
      <input
        type="checkbox"
        className="peer relative col-start-1 row-start-1 m-0 size-5 appearance-none rounded border-[1.5px] border-line-strong bg-surface checked:border-indicator checked:bg-indicator disabled:opacity-50 pointer-coarse:before:absolute pointer-coarse:before:-inset-x-3 pointer-coarse:before:-inset-y-2 pointer-coarse:before:content-[''] forced-colors:appearance-auto"
        {...props}
      />
      <Check
        aria-hidden
        strokeWidth={3}
        // relative la pone encima de la casilla, que también lo es
        className="pointer-events-none relative col-start-1 row-start-1 size-3.5 text-surface opacity-0 peer-checked:opacity-100 forced-colors:hidden"
      />
    </span>
  );
}

export function CheckboxField({
  label,
  hint,
  className,
  describedBy,
  ...props
}: Omit<FieldShell, 'error'> & Omit<ComponentProps<'input'>, 'className' | 'type'>) {
  const id = useId();
  const hintId = hint ? `${id}-ayuda` : undefined;
  return (
    <div className={cn('flex items-start gap-3', className)}>
      <CheckboxInput
        id={id}
        aria-describedby={[hintId, describedBy].filter(Boolean).join(' ') || undefined}
        {...props}
      />
      <div className="flex flex-col">
        <label htmlFor={id} className="text-base font-semibold text-fg">
          {label}
        </label>
        {hint ? (
          <p id={hintId} className="text-sm text-fg-muted">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}
