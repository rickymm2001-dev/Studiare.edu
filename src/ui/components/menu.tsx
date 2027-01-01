// Menú desplegable y burbuja. El menú es para acciones, se recorre con flechas, Inicio, Fin y la primera letra, y se cierra
// con Escape. La burbuja es para contenido con campos o enlaces, que se recorre con el tabulador. Los dos son de Radix y
// pesan, así que se importan desde pantallas que cargan por demanda
import { Check } from 'lucide-react';
import { DropdownMenu, Popover } from 'radix-ui';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { cn } from '@/ui/cn';

const surface =
  'animate-menu z-50 border border-line bg-surface text-fg shadow-raised outline-none';
// La opción resaltada lleva una sola marca. Con el puntero es el fondo pastel. Con el teclado es el anillo de foco por
// dentro y sin fondo, porque el pastel da 1.1 a 1 sobre el blanco y solo no se distingue
const itemClass =
  'flex min-h-touch cursor-pointer items-center gap-2.5 rounded-sm px-3 text-base font-medium -outline-offset-2 select-none data-disabled:pointer-events-none data-disabled:opacity-50 sm:min-h-9 pointer-coarse:min-h-touch [&_svg]:size-4 [&_svg]:shrink-0';
const highlight =
  'data-highlighted:text-heading data-highlighted:not-focus-visible:bg-primary-soft';

type Side = 'top' | 'right' | 'bottom' | 'left';
type Align = 'start' | 'center' | 'end';

export function Menu({
  trigger,
  align = 'end',
  side = 'bottom',
  className,
  onCloseAutoFocus,
  children,
}: {
  /** El botón que lo abre. Le da nombre al menú, así que lleva texto o aria-label */
  trigger: ReactElement;
  align?: Align;
  side?: Side;
  className?: string;
  /** Al cerrarse el foco regresa al botón. Con preventDefault se queda en lo que la acción abrió */
  onCloseAutoFocus?: (event: Event) => void;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={8}
          {...(onCloseAutoFocus ? { onCloseAutoFocus } : {})}
          className={cn(
            surface,
            // Nunca pasa del lugar que hay entre su botón y la orilla de la ventana. Lo demás se recorre adentro
            'max-h-[min(70vh,28.75rem,var(--radix-dropdown-menu-content-available-height))] max-w-[min(20rem,calc(100vw-1rem))] min-w-50 overflow-y-auto rounded-[1rem] p-1.5',
            className,
          )}
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Una acción. Con asChild pinta su hijo, por ejemplo un Link con su icono adentro */
export function MenuItem({
  danger = false,
  className,
  ...props
}: ComponentProps<typeof DropdownMenu.Item> & {
  /** Borrar, suspender o cerrar */
  danger?: boolean;
}) {
  return (
    <DropdownMenu.Item
      className={cn(
        itemClass,
        danger
          ? 'text-danger data-highlighted:not-focus-visible:bg-danger-soft'
          : [highlight, '[&_svg]:text-fg-muted'],
        className,
      )}
      {...props}
    />
  );
}

const choiceClass =
  'justify-between data-[state=checked]:font-semibold data-[state=checked]:text-heading';

/** Una opción que se prende o se apaga. La palomita y aria-checked dicen si está puesta */
export function MenuCheckItem({
  className,
  children,
  ...props
}: ComponentProps<typeof DropdownMenu.CheckboxItem>) {
  return (
    <DropdownMenu.CheckboxItem
      className={cn(itemClass, highlight, choiceClass, className)}
      {...props}
    >
      <span className="flex min-w-0 items-center gap-2.5">{children}</span>
      <DropdownMenu.ItemIndicator>
        <Check aria-hidden />
      </DropdownMenu.ItemIndicator>
    </DropdownMenu.CheckboxItem>
  );
}

/** Opciones de las que solo una está puesta. El lector de pantalla las anuncia como un grupo, así que lleva aria-label */
export function MenuRadioGroup(
  props: ComponentProps<typeof DropdownMenu.RadioGroup> & { 'aria-label': string },
) {
  return <DropdownMenu.RadioGroup {...props} />;
}

/** Una de esas opciones. Se ve igual que MenuCheckItem */
export function MenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof DropdownMenu.RadioItem>) {
  return (
    <DropdownMenu.RadioItem className={cn(itemClass, highlight, choiceClass, className)} {...props}>
      <span className="flex min-w-0 items-center gap-2.5">{children}</span>
      <DropdownMenu.ItemIndicator>
        <Check aria-hidden />
      </DropdownMenu.ItemIndicator>
    </DropdownMenu.RadioItem>
  );
}

export function MenuLabel({ className, ...props }: ComponentProps<typeof DropdownMenu.Label>) {
  return (
    <DropdownMenu.Label
      className={cn('px-3 pt-2 pb-1 text-sm font-semibold text-fg-muted', className)}
      {...props}
    />
  );
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="mx-1 my-1.5 h-px bg-line" />;
}

export function Bubble({
  trigger,
  label,
  open,
  onOpenChange,
  align = 'center',
  side = 'bottom',
  className,
  children,
}: {
  trigger: ReactElement;
  /** El nombre de la burbuja para el lector de pantalla */
  label: string;
  /** Sin open se abre y se cierra sola. Con open manda quien la usa */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: Align;
  side?: Side;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Popover.Root
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange ? { onOpenChange } : {})}
    >
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={label}
          align={align}
          side={side}
          sideOffset={8}
          collisionPadding={8}
          className={cn(
            surface,
            'flex w-[min(21.25rem,calc(100vw-1rem))] flex-col gap-3 rounded-lg p-4',
            className,
          )}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
