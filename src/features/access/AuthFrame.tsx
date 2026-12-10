// Marco de crear cuenta y entrar (rediseño de marca). A la izquierda, en escritorio, un panel marino con la fuente
// de títulos de la app y tres datos de lo que ya existe. A la derecha, el formulario de siempre. En el teléfono el formulario va
// primero y el panel queda abajo, así quien llega a entrar no tiene que bajar. Solo es presentación
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { accessLaneText } from '@/i18n/lanes/access';
import './authFrame.css';

const frame = accessLaneText.frame;

export function AuthFrame({
  variant,
  children,
}: {
  variant: 'signUp' | 'signIn';
  children: ReactNode;
}) {
  const copy = frame[variant];
  return (
    <div className="grid w-full gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-stretch lg:gap-10">
      <div className="flex min-w-0 flex-col gap-4 lg:order-2 lg:py-4">{children}</div>
      <aside
        aria-label={frame.pointsLabel}
        className="auth-panel relative isolate flex flex-col justify-between gap-8 overflow-hidden rounded-xl p-7 text-white sm:p-9 lg:order-1"
      >
        <div className="flex flex-col gap-6">
          <p className="auth-panel__title m-0">{copy.title}</p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {copy.points.map((point) => (
              <li key={point} className="flex items-start gap-3 text-[0.9875rem] leading-snug">
                <span
                  aria-hidden
                  className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-[#0f96e3]"
                >
                  <Check className="size-3.5" />
                </span>
                <span className="text-[#dbe8f6]">{point}</span>
              </li>
            ))}
          </ul>
        </div>
        <Link
          to={screenPath('home')}
          className="inline-flex min-h-11 items-center self-start rounded-sm font-semibold text-white underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white"
        >
          {frame.backHome}
        </Link>
      </aside>
    </div>
  );
}
