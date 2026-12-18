// Campo de contraseña con botón para mostrar lo escrito. El botón es un interruptor con aria-pressed y nombre fijo
// (Mostrar contraseña), apunta a su campo con aria-controls y toma de descripción la etiqueta del campo, para que
// con dos contraseñas en la misma forma se sepa cuál muestra. No es de envío, así que no manda la forma. El campo
// conserva su autocomplete (current-password o new-password) al cambiar entre password y text, que es lo que leen
// los gestores de contraseñas, y vuelve a ocultarse al enviar la forma para que el navegador ofrezca guardarla y
// lo escrito no quede en el historial de autocompletar.
import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { accessLaneText } from '@/i18n/lanes/access';
import { cn } from '@/ui/cn';
import { FieldShellView, fieldControl, type FieldShell } from './field';

export function PasswordField({
  label,
  hint,
  error,
  className,
  toggleLabel = accessLaneText.password.show,
  ...props
}: Omit<FieldShell, 'labelHidden'> &
  Omit<ComponentProps<'input'>, 'className' | 'type'> & {
    /** El nombre del botón. Por omisión, Mostrar contraseña */
    toggleLabel?: string;
  }) {
  const id = useId();
  const nameId = `${id}-nombre`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const hide = () => {
      setVisible(false);
    };
    form.addEventListener('submit', hide);
    return () => {
      form.removeEventListener('submit', hide);
    };
  }, []);

  return (
    <FieldShellView id={id} label={label} hint={hint} error={error} className={className}>
      {(describedBy) => (
        <div className="relative">
          <input
            ref={inputRef}
            id={id}
            type={visible ? 'text' : 'password'}
            data-password-field=""
            className={cn(fieldControl, 'pr-12')}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            // Visible es texto plano. Sin esto el teléfono lo corrige o le pone mayúscula
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            {...props}
          />
          <span id={nameId} hidden>
            {label}
          </span>
          <button
            type="button"
            aria-label={toggleLabel}
            aria-describedby={nameId}
            aria-controls={id}
            aria-pressed={visible}
            title={visible ? accessLaneText.password.hide : accessLaneText.password.show}
            className="absolute top-1/2 right-0.5 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-focus"
            onClick={() => {
              setVisible((current) => !current);
            }}
          >
            {visible ? (
              <EyeOff aria-hidden className="size-5" />
            ) : (
              <Eye aria-hidden className="size-5" />
            )}
          </button>
        </div>
      )}
    </FieldShellView>
  );
}
