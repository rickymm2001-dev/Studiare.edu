// La bitácora de una persona. Cada renglón dice la fecha, quién y qué cambió en una frase, con el motivo entre
// comillas. Ver más pide más renglones, hasta el tope del servidor, y al llegar al tope lo dice para que nadie crea que
// ese es todo el historial. Si la función del servidor todavía no existe, lo dice y el resto de la tarjeta sigue
// funcionando
import { useEffect, useRef, useState } from 'react';
import {
  PERSON_LOG_MAX,
  PERSON_LOG_PAGE,
  type PeopleApi,
  type PeopleFailure,
  type PersonLogEntry,
} from '@/data/admin/people/peopleApi';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { failureText } from './failureText';
import { describeLogEntry, logDate } from './logSentence';

const text = peopleLaneText.log;

type State =
  | { status: 'loading' }
  | { status: 'failed'; reason: PeopleFailure }
  | { status: 'ready'; entries: PersonLogEntry[] };

export function PersonLog({
  api,
  userId,
  refreshKey,
}: {
  api: PeopleApi;
  userId: string;
  /** Cambia después de cada modificación, para volver a leer la bitácora */
  refreshKey: number;
}) {
  const [limit, setLimit] = useState(PERSON_LOG_PAGE);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  });

  useEffect(() => {
    let stopped = false;
    void apiRef.current.log(userId, limit).then((result) => {
      if (stopped) return;
      setState(
        result.ok
          ? { status: 'ready', entries: result.value }
          : { status: 'failed', reason: result.reason },
      );
    });
    return () => {
      stopped = true;
    };
  }, [userId, limit, refreshKey, tick]);

  const canMore =
    state.status === 'ready' && state.entries.length >= limit && limit < PERSON_LOG_MAX;
  // Con el tope lleno puede haber movimientos más antiguos que ya no se pueden pedir
  const capped = state.status === 'ready' && state.entries.length >= PERSON_LOG_MAX;

  return (
    <section aria-label={text.title} className="flex flex-col gap-3">
      {state.status === 'loading' ? <LoadingState label={peopleLaneText.loading} /> : null}
      {state.status === 'failed' && state.reason === 'log_missing' ? (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm">
          {text.unavailable}
        </p>
      ) : null}
      {state.status === 'failed' && state.reason !== 'log_missing' ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
            {text.failed(failureText(state.reason))}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              setState({ status: 'loading' });
              setTick((value) => value + 1);
            }}
          >
            {peopleLaneText.retry}
          </Button>
        </div>
      ) : null}
      {state.status === 'ready' && state.entries.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : null}
      {state.status === 'ready' && state.entries.length > 0 ? (
        <ol aria-label={text.title} className="flex flex-col divide-y divide-line">
          {state.entries.map((entry, index) => {
            const line = describeLogEntry(entry);
            return (
              <li
                key={`${entry.at}-${entry.source}-${String(index)}`}
                className="flex flex-col gap-1 py-3"
              >
                <time dateTime={entry.at} className="text-xs text-fg-muted">
                  {logDate(entry.at)}
                </time>
                <p className="text-sm">{line.sentence}</p>
                {line.reason ? (
                  <p className="text-sm text-fg-muted">{text.reasonQuote(line.reason)}</p>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
      {canMore ? (
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              setLimit((value) => Math.min(value + PERSON_LOG_PAGE, PERSON_LOG_MAX));
            }}
          >
            {text.more}
          </Button>
        </div>
      ) : null}
      {capped ? <p className="text-sm text-fg-muted">{text.capped(PERSON_LOG_MAX)}</p> : null}
    </section>
  );
}
