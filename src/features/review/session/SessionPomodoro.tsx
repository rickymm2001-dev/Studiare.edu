// El Pomodoro dentro de la sesión, un solo botón que lo empieza, lo pausa y lo sigue. En computadora el tiempo que queda ya
// se ve en la píldora de la barra, así que aquí solo va en el teléfono, donde esa píldora no sale
import { Pause, Play, Timer } from 'lucide-react';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { Button } from '@/ui/components/button';
import { formatClock, phaseMinutes } from '../../pomodoro/timer';
import { usePomodoro } from '../../pomodoro/usePomodoro';
import type { ReadySession } from '../../shared/RequireSession';

const text = reviewStudyText.session;

export function SessionPomodoro({ session }: { session: ReadySession }) {
  const { state, config, left, start, pause, resume } = usePomodoro(session);
  const className = 'min-h-touch px-3 text-primary-ink lg:min-h-9';
  if (state.status === 'idle') {
    const minutes = phaseMinutes(state.phase, config);
    return (
      <Button
        variant="ghost"
        size="sm"
        className={className}
        onClick={start}
        aria-label={text.pomodoro(minutes)}
      >
        <Timer aria-hidden />
        {/* En el teléfono va corto, para que quepa junto a Terminar sesión */}
        <span className="sm:hidden">{t.review.minutes(minutes)}</span>
        <span className="max-sm:hidden">{text.pomodoro(minutes)}</span>
      </Button>
    );
  }
  const running = state.status === 'running';
  const clock = formatClock(left);
  return (
    <Button
      variant="ghost"
      size="sm"
      className={className}
      onClick={running ? pause : resume}
      aria-label={`${running ? text.pomodoroPause : text.pomodoroResume}. ${text.pomodoroLeft(clock)}`}
    >
      {running ? <Pause aria-hidden /> : <Play aria-hidden />}
      <span className="tabular-nums lg:hidden">{clock}</span>
      <span className="max-lg:hidden">{running ? text.pomodoroPause : text.pomodoroResume}</span>
    </Button>
  );
}
