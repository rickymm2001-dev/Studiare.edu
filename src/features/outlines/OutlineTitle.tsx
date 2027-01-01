// El título del apunte abierto. Es un solo renglón que crece si no cabe, así un título largo se lee completo también en el
// teléfono. No guarda saltos de línea. Enter no hace nada y lo pegado con saltos queda con espacios
import { useLayoutEffect, useRef, type ComponentProps } from 'react';

export function OutlineTitle({
  onTitle,
  value,
  ...props
}: Pick<ComponentProps<'textarea'>, 'id' | 'readOnly' | 'aria-invalid' | 'aria-describedby'> & {
  value: string;
  onTitle: (title: string) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  // Donde el navegador no conoce field-sizing, el alto se mide
  useLayoutEffect(() => {
    const node = field.current;
    if (!node || (typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content'))) return;
    node.style.height = 'auto';
    if (node.scrollHeight > 0) node.style.height = `${String(node.scrollHeight)}px`;
  }, [value]);
  return (
    <textarea
      ref={field}
      rows={1}
      maxLength={120}
      value={value}
      className="field-sizing-content min-h-touch w-full min-w-0 resize-none overflow-hidden rounded-sm bg-transparent px-1 py-1.5 text-title-lg font-extrabold tracking-tight text-heading"
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.preventDefault();
      }}
      onChange={(event) => {
        onTitle(event.target.value.replace(/\s*[\r\n]+\s*/g, ' '));
      }}
      {...props}
    />
  );
}
