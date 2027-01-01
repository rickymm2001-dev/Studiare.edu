// Accesos directos de Inicio. Cada apartado con cómo va hoy, también sus pestañas, para saber dónde hace falta entrar
import { ChevronRight, Zap } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { BoardCard } from '@/features/admin/board/BoardCard';
import { cn } from '@/ui/cn';
import { sectionPath, summaryOf, type PanelSection } from './panelSections';
import type { PanelStatus } from './panelStatus';

export function ShortcutsCard({
  title,
  period,
  base,
  sections,
  lines,
}: {
  title: string;
  period: string;
  base: string;
  sections: readonly PanelSection[];
  lines: Readonly<Record<string, PanelStatus | null>>;
}) {
  const id = useId();
  return (
    <BoardCard id={id} title={title} icon={<Zap strokeWidth={2} />} line={period}>
      <ul className="m-0 mt-4 grid list-none gap-x-6 p-0 sm:grid-cols-2 xl:grid-cols-3">
        {sections.map((section) => {
          const summary = summaryOf(section, lines);
          const Icon = section.icon;
          return (
            <li
              key={section.id}
              className="relative flex items-center gap-3 border-t border-line py-3 hover:bg-muted"
            >
              <Icon aria-hidden strokeWidth={2} className="size-5 shrink-0 text-primary-ink" />
              <span className="flex min-w-0 flex-1 flex-col">
                <Link
                  to={sectionPath(base, section.id)}
                  className="font-bold text-fg after:absolute after:inset-0 after:content-['']"
                >
                  {section.title}
                </Link>
                {summary.length === 0 ? (
                  <span className="text-sm text-fg-muted">{section.hint}</span>
                ) : null}
                {summary.map(({ status, alert }) => (
                  <span
                    key={status}
                    className={cn(
                      'text-sm',
                      alert ? 'font-semibold text-warning' : 'text-fg-muted',
                    )}
                  >
                    {status}
                  </span>
                ))}
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
            </li>
          );
        })}
      </ul>
    </BoardCard>
  );
}
