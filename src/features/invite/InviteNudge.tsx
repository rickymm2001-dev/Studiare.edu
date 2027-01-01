// El aviso para invitar, que dice sin rodeos que invitar da créditos para más cursos. Va en pastel plano y no grita. Con
// variant card es la tarjeta de Inicio, y con line un renglón al final de otra cosa. Todas las cifras salen de la cuenta
// (useReferralSummary), y mientras no se saben o no aplican no pinta nada. Quien lo use lo baja con lazy
import { Copy, UserPlus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '@/app/session';
import { formatCredits, referralsLaneText } from '@/i18n/lanes/referrals';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { canShowNudge, dismissNudge, markLineShown, type NudgeVariant } from './nudgeStore';
import {
  useReferralSummary,
  type LoadReferralSummary,
  type ReferralSummary,
} from './useReferralSummary';
import { useShareInvite, type ShareInviteDeps } from './useShareInvite';

const text = referralsLaneText.nudge;

interface InviteNudgeProps {
  variant?: NudgeVariant;
  className?: string;
  /** Para las pruebas. Por omisión leen la nube */
  loadSummary?: LoadReferralSummary;
  share?: ShareInviteDeps;
}

export function InviteNudge({ variant = 'card', className, loadSummary, share }: InviteNudgeProps) {
  const session = useSession();
  const summary = useReferralSummary(loadSummary);
  const accountId = session.status === 'ready' && !session.isDemo ? session.user.id : null;
  if (accountId === null || summary === null) return null;
  return (
    <Nudge
      key={accountId}
      accountId={accountId}
      summary={summary}
      variant={variant}
      className={className}
      share={share}
    />
  );
}

function Nudge({
  accountId,
  summary,
  variant,
  className,
  share,
}: {
  accountId: string;
  summary: ReferralSummary;
  variant: NudgeVariant;
  className: string | undefined;
  share: ShareInviteDeps | undefined;
}) {
  // Se decide una vez al aparecer, para que anotar que ya se vio no lo quite de la vista
  const [shown, setShown] = useState(() => canShowNudge(accountId, variant, Date.now()));
  const { state, copy } = useShareInvite(share);
  const titleId = useId();
  useEffect(() => {
    if (shown && variant === 'line') markLineShown(accountId, Date.now());
  }, [shown, variant, accountId]);
  if (!shown) return null;

  const card = variant === 'card';
  const balance = summary.availableMxn > 0;
  const actions = (
    <div className="flex flex-wrap items-center gap-1 sm:gap-2">
      <Button
        size="sm"
        variant={card ? 'primary' : 'light'}
        className="min-h-touch sm:min-h-9"
        disabled={state.status === 'busy'}
        onClick={() => void copy()}
      >
        <Copy aria-hidden className="max-sm:hidden" />
        {state.status === 'busy' ? text.copying : text.copy}
      </Button>
      {card && balance ? (
        <Button asChild size="sm" variant="light" className="min-h-touch sm:min-h-9">
          <Link to={shellNavText.paths.catalog}>{text.store}</Link>
        </Button>
      ) : null}
      <Button asChild size="sm" variant="link" className="min-h-touch px-2 sm:min-h-9">
        <Link to={referralsLaneText.paths.invite}>{text.how}</Link>
      </Button>
      <Button
        size="sm"
        variant="link"
        className="min-h-touch px-2 text-fg-muted no-underline hover:text-fg hover:underline sm:min-h-9"
        onClick={() => {
          dismissNudge(accountId, Date.now());
          setShown(false);
        }}
      >
        {text.dismiss}
      </Button>
    </div>
  );
  // La región existe desde antes, para que el lector de pantalla diga lo que pasó al copiar
  const result = (
    <div role="status" className="text-sm empty:hidden">
      {state.status === 'copied' ? referralsLaneText.invite.copied : null}
      {state.status === 'failed' ? text.failed : null}
      {state.status === 'manual' ? (
        <>
          {text.manual}
          <span className="mt-1 block font-mono break-all select-all">{state.url}</span>
        </>
      ) : null}
    </div>
  );

  if (!card) {
    return (
      <section
        aria-label={text.label}
        className={cn(
          'flex flex-col gap-2 rounded-lg bg-primary-soft px-4 py-3 text-fg',
          className,
        )}
      >
        <p className="m-0 text-base">{text.line(summary.percent)}</p>
        {actions}
        {result}
      </section>
    );
  }
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        // En computadora es una franja, el texto a la izquierda y los botones a la derecha
        'flex flex-col gap-3 rounded-lg bg-primary-soft p-5 text-fg lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:py-4',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <UserPlus aria-hidden className="mt-0.5 size-6 shrink-0 text-primary-ink" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={titleId} className="m-0 text-xl font-bold text-heading text-balance">
            {balance ? text.balance(formatCredits(summary.availableMxn)) : text.title}
          </h2>
          <p className="m-0 max-w-reading text-base leading-relaxed">
            {text.body(summary.percent)}
          </p>
          <p className="m-0 max-w-reading text-sm text-fg-muted">
            {text.rules(summary.availableAfterDays, summary.expiresMonths, summary.maxSharePercent)}
          </p>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-2 lg:max-w-[45%] lg:shrink-0">
        {actions}
        {result}
      </div>
    </section>
  );
}
