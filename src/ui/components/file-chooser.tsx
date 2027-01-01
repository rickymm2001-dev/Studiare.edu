// Selector de archivo en español con la forma de los botones de la app (H07 de la revisión de diseño
// de B2). El input nativo queda oculto porque su botón y su texto salen en el idioma del navegador.
// La etiqueta con forma de botón lo abre y el foco del input se dibuja en ella. El nombre accesible
// es la etiqueta visible del campo seguida del texto del botón, así incluye lo que se ve (WCAG
// 2.5.3) y getByLabel con la etiqueta del campo sigue funcionando, igual que setInputFiles.
// Con dropText también recibe archivos soltados encima. El botón sigue siendo el camino con teclado.
import { FolderOpen } from 'lucide-react';
import { useState, type DragEvent, type ReactNode } from 'react';
import { uiText } from '@/i18n/lanes/ui';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { matchesAccept } from './fileAccept';

export function FileChooser({
  id,
  labelledBy,
  describedBy,
  accept,
  disabled = false,
  fileName,
  chooseText,
  emptyText,
  icon = <FolderOpen aria-hidden />,
  onChoose,
  onChooseMany,
  dropText,
  zoneIcon,
  zoneHint,
}: {
  id: string;
  /** Id de la etiqueta visible del campo, que va primero en su nombre */
  labelledBy: string;
  /** Id de la ayuda del campo, si la hay */
  describedBy?: string;
  accept: string;
  disabled?: boolean;
  /** Último archivo elegido. null si todavía no hay ninguno */
  fileName: string | null;
  chooseText: string;
  emptyText: string;
  icon?: ReactNode;
  onChoose?: (file: File | undefined) => void | Promise<void>;
  /** Con esta se pueden elegir varios a la vez, y se usa en lugar de onChoose */
  onChooseMany?: (files: File[]) => void | Promise<void>;
  /** Con este texto se vuelve una zona donde se sueltan archivos, por ejemplo Arrastra aquí tu PDF */
  dropText?: string;
  /** Con este la zona es lo principal de la pantalla, con su icono arriba y el botón lleno */
  zoneIcon?: ReactNode;
  /** La ayuda dentro de la zona, debajo de su título */
  zoneHint?: ReactNode;
}) {
  const nameId = `${id}-elegido`;
  const chooseId = `${id}-boton`;
  const [over, setOver] = useState(false);
  const [rejected, setRejected] = useState(false);
  const zone = dropText !== undefined;
  const main = zone && zoneIcon !== undefined;

  const allow = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    // Aunque esté deshabilitado se detiene, porque si no el navegador abre el archivo y se pierde la página
    event.preventDefault();
    event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
    if (!disabled) setOver(true);
  };
  const drop = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setOver(false);
    if (disabled) return;
    const files = [...event.dataTransfer.files];
    const good = files.filter((file) => matchesAccept(file, accept));
    if (!onChooseMany) {
      // Donde cabe uno, soltar varios no escoge por el alumno. No entra ninguno y se le dice
      const one = files.length === 1 ? good[0] : undefined;
      setRejected(!one);
      if (one) void onChoose?.(one);
      return;
    }
    setRejected(good.length < files.length);
    if (good.length > 0) void onChooseMany(good);
  };

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1',
        zone &&
          'flex-col justify-center gap-y-2 rounded-lg border-[1.5px] border-dashed border-line-strong px-4 py-6 text-center transition-colors duration-(--enarm-t-fast)',
        main && 'gap-y-3 px-6 py-10',
        zone && over && 'border-indicator bg-primary-soft',
        zone && disabled && 'opacity-60',
      )}
      {...(zone
        ? {
            onDragEnter: allow,
            onDragOver: allow,
            onDragLeave: (event: DragEvent) => {
              // Pasar sobre el botón de adentro no es salir de la zona
              if (
                event.relatedTarget instanceof Node &&
                event.currentTarget.contains(event.relatedTarget)
              ) {
                return;
              }
              setOver(false);
            },
            onDrop: drop,
          }
        : {})}
    >
      <input
        id={id}
        type="file"
        accept={accept}
        multiple={onChooseMany !== undefined}
        disabled={disabled}
        aria-labelledby={`${labelledBy} ${chooseId}`}
        aria-describedby={describedBy ? `${describedBy} ${nameId}` : nameId}
        className="peer sr-only"
        onChange={(event) => {
          const input = event.target;
          setRejected(false);
          const done = onChooseMany
            ? onChooseMany([...(input.files ?? [])])
            : onChoose?.(input.files?.[0]);
          void Promise.resolve(done).finally(() => {
            // Así se puede elegir el mismo archivo otra vez
            input.value = '';
          });
        }}
      />
      {main ? (
        <span
          aria-hidden
          className="grid size-10 place-items-center rounded-md bg-primary-soft text-heading [&_svg]:size-5"
        >
          {zoneIcon}
        </span>
      ) : null}
      {zone ? (
        <span className={cn('text-fg', main ? 'text-lg font-bold' : 'text-base font-medium')}>
          {dropText}
        </span>
      ) : null}
      {zoneHint}
      {/* La etiqueta con forma de botón queda fuera del árbol de accesibilidad para no leerse dos
          veces. Su texto entra al nombre del input por aria-labelledby */}
      <Button
        asChild
        variant={main ? 'primary' : 'secondary'}
        size={main ? 'md' : 'sm'}
        className="cursor-pointer pointer-coarse:min-h-touch peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:pointer-events-none peer-disabled:opacity-50"
      >
        <label id={chooseId} htmlFor={id} aria-hidden>
          {icon}
          {chooseText}
        </label>
      </Button>
      <span
        id={nameId}
        className={cn(
          'min-w-0 text-sm break-all text-fg-muted',
          // En la zona principal la falta de archivo ya se ve. Se queda para el lector de pantalla
          main && fileName === null && 'sr-only',
        )}
      >
        {fileName ?? emptyText}
      </span>
      {zone ? (
        <span role="status" className="text-sm font-semibold text-danger empty:hidden">
          {rejected ? (onChooseMany ? uiText.drop.someSkipped : uiText.drop.onlyOne) : ''}
        </span>
      ) : null}
    </div>
  );
}
