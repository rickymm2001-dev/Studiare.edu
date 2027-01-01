// El aviso centrado de un carrito vacío y de un historial sin compras. Un icono en pastel, una frase y a dónde ir
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyPurchase({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="animate-rise flex flex-col items-center gap-2 rounded-xl border border-line bg-surface px-5 py-14 text-center">
      <span
        aria-hidden
        className="mb-2 grid size-16 place-items-center rounded-lg bg-primary-soft text-primary-ink"
      >
        <Icon strokeWidth={1.75} className="size-7" />
      </span>
      <h2 className="m-0 text-xl font-bold text-heading text-balance">{title}</h2>
      <p className="m-0 max-w-[46ch] text-fg-muted text-pretty">{description}</p>
      <div className="mt-4 flex flex-col items-center gap-3">{children}</div>
    </section>
  );
}
