// Un botón que mientras no se puede usar sigue en la página con aria-disabled, en vez de apagarse con disabled. Apagado soltaría el
// foco, y la pregunta que abrió no se lo podría regresar al cerrarse, así que quien usa teclado volvería al inicio de la página.
// Se ve igual que uno apagado y tocarlo no hace nada
import type { ComponentProps } from 'react';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';

/** Su color de siempre al pasarle el puntero o presionarlo. Cambiar diría que sí hizo algo */
const STILL = {
  primary: 'aria-disabled:hover:bg-primary aria-disabled:active:bg-primary',
  secondary: 'aria-disabled:hover:bg-surface',
} as const;

export function HeldButton({
  held,
  variant = 'primary',
  className,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Button>, 'asChild' | 'variant' | 'aria-disabled'> & {
  /** Por ahora no se puede usar, porque algo se guarda o porque no hay nada que hacer */
  held: boolean;
  variant?: keyof typeof STILL;
}) {
  return (
    <Button
      {...props}
      variant={variant}
      aria-disabled={held || undefined}
      className={cn(
        'aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:active:scale-none',
        STILL[variant],
        className,
      )}
      onClick={(event) => {
        // Si es el de guardar de un formulario, tampoco lo manda
        if (held) event.preventDefault();
        else onClick?.(event);
      }}
    />
  );
}
