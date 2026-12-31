// La lista de intentos enviados de un cuestionario, del más reciente al más viejo. Cada renglón dice la fecha, cuántas
// salieron bien y la calificación. Nunca las respuestas. La usan la pantalla de inicio y Mis calificaciones
import type { QuizAttemptSummary } from '@/data/catalog/quizzes';
import { contentLaneText } from '@/i18n/lanes/content';
import { Badge } from '@/ui/components/badge';
import { attemptDate, roundScore } from './quizHistory';

const text = contentLaneText.quiz;

/** Cuántos intentos se ven sin abrir los anteriores */
const VISIBLE = 5;

function Row({ attempt }: { attempt: QuizAttemptSummary }) {
  const score = roundScore(attempt.score);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2.5 last:border-b-0">
      <span className="flex min-w-0 flex-col">
        <time dateTime={attempt.submittedAt} className="font-semibold text-fg">
          {attemptDate(attempt.submittedAt)}
        </time>
        <span className="text-sm text-fg-muted">
          {attempt.gradedCount === 0
            ? text.history.ungraded
            : text.history.row(attempt.correctCount, attempt.gradedCount)}
        </span>
      </span>
      <span className="flex items-center gap-2">
        {attempt.late ? <Badge variant="warning">{text.history.late}</Badge> : null}
        <span className="text-base font-bold tabular-nums text-heading">
          {score === null ? text.intro.noScoreValue : text.score(String(score))}
        </span>
      </span>
    </li>
  );
}

export function QuizAttemptList({
  attempts,
  total = attempts.length,
}: {
  attempts: readonly QuizAttemptSummary[];
  /** Cuántos intentos hay en el servidor, si son más de los que llegaron */
  total?: number;
}) {
  const first = attempts.slice(0, VISIBLE);
  const rest = attempts.slice(VISIBLE);
  return (
    <div className="flex flex-col gap-2">
      <ol className="m-0 flex list-none flex-col p-0">
        {first.map((attempt) => (
          <Row key={attempt.id} attempt={attempt} />
        ))}
      </ol>
      {rest.length > 0 ? (
        <details>
          <summary className="flex min-h-touch cursor-pointer items-center text-sm font-semibold text-primary-ink underline underline-offset-4">
            {text.history.older(rest.length)}
          </summary>
          <ol className="m-0 mt-1 flex list-none flex-col border-t border-line p-0">
            {rest.map((attempt) => (
              <Row key={attempt.id} attempt={attempt} />
            ))}
          </ol>
        </details>
      ) : null}
      {total > attempts.length ? (
        <p className="text-sm text-fg-muted">{text.history.truncated(attempts.length, total)}</p>
      ) : null}
    </div>
  );
}
