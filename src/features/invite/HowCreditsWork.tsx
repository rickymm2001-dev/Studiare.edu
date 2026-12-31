// Cómo ganas créditos, en tres pasos. El porcentaje y los días son los que manda el servidor en my_credits, aquí no hay
// ninguna cifra escrita ni se calcula nada
import { Coins, Link2, ShoppingCart, type LucideIcon } from 'lucide-react';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Card, CardTitle } from '@/ui/components/card';

const text = referralsLaneText.how;

export function HowCreditsWork({
  percent,
  availableAfterDays,
}: {
  /** Qué parte de lo que paga su invitado recibe en créditos */
  percent: number;
  /** Los días completos que pasan antes de que lleguen */
  availableAfterDays: number;
}) {
  const steps: readonly { icon: LucideIcon; title: string; body: string }[] = [
    { icon: Link2, ...text.share },
    { icon: ShoppingCart, title: text.buy.title, body: text.buy.body(percent) },
    { icon: Coins, title: text.arrive.title, body: text.arrive.body(availableAfterDays) },
  ];
  return (
    <Card aria-labelledby="invitar-como">
      <CardTitle as="h2" id="invitar-como" className="text-xl">
        {text.title}
      </CardTitle>
      {/* La línea que une los pasos va a un lado del icono en computadora y debajo de él en el teléfono */}
      <ol className="mt-4 mb-0 grid list-none gap-5 p-0 sm:grid-cols-3 sm:gap-6">
        {steps.map(({ icon: Icon, title, body }) => (
          <li key={title} className="group relative flex gap-3.5 sm:flex-col sm:gap-3">
            <span
              aria-hidden
              className="absolute top-12 -bottom-3 left-5 w-px bg-line group-last:hidden sm:top-5 sm:-right-3 sm:bottom-auto sm:left-13 sm:h-px sm:w-auto"
            />
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary-ink"
            >
              <Icon strokeWidth={1.75} className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <h3 className="m-0 text-lg font-bold tracking-normal text-fg">{title}</h3>
              <p className="m-0 text-base leading-relaxed text-fg-muted">{body}</p>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
