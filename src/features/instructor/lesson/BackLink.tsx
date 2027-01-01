// El enlace de volver, arriba del título. El mismo de la página del curso
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation } from 'react-router';

export function BackLink({ to, children }: { to: string; children: string }) {
  // De qué panel se llegó viaja de ida y de vuelta
  const navState: unknown = useLocation().state;
  return (
    <Link
      to={to}
      state={navState}
      className="inline-flex min-h-8 items-center gap-1.5 rounded-full pr-2 text-sm font-semibold text-primary-ink hover:underline pointer-coarse:min-h-touch"
    >
      <ArrowLeft aria-hidden className="size-4 shrink-0" />
      {children}
    </Link>
  );
}
