// Errores del navegador (pantalla 25, Fase G, G5, D-107). Lista los errores más recientes que mandaron
// los navegadores de alumnos con el permiso de mejora anónima, agrupados por huella y con su conteo.
// Solo se leen con la cuenta de la nube de un admin o del dueño, por el permiso por fila.
import { useEffect, useId, useState } from 'react';
import { useCloud } from '@/app/cloudState';
import { fetchClientErrors, type ClientErrorRow } from '@/data/cloud/clientErrors';
import { loadCloud } from '@/data/cloud/client';
import { adminText } from '@/i18n/admin';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { formatDateTime } from './format';
import { InfoToggle } from './InfoToggle';

type State =
  { status: 'loading' } | { status: 'failed' } | { status: 'ready'; rows: ClientErrorRow[] };

const KIND_BADGE = { error: 'danger', rejection: 'warning', render: 'danger' } as const;

/** Un error en Sitio. El mensaje y sus datos a la izquierda, las veces y el detalle a la derecha, y el detalle abierto abajo */
function CompactError({ row }: { row: ClientErrorRow }) {
  const text = adminText.clientErrors;
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li className="grid gap-x-4 gap-y-2 border-t border-line py-3 text-sm @lg:grid-cols-[minmax(0,1fr)_auto] @lg:items-center">
      <div className="min-w-0">
        <p id={`${id}-mensaje`} className="m-0 font-semibold break-words text-fg">
          {row.message}
        </p>
        <p className="m-0 break-words text-fg-muted">
          {text.meta(row.screen, row.version, formatDateTime(row.last_seen))}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={KIND_BADGE[row.kind]}>{text.kinds[row.kind]}</Badge>
        <Badge variant="neutral">{text.times(row.occurrences)}</Badge>
        {row.stack ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-primary-ink pointer-coarse:min-h-touch"
            aria-expanded={open}
            aria-controls={`${id}-detalle`}
            aria-describedby={`${id}-mensaje`}
            onClick={() => {
              setOpen(!open);
            }}
          >
            {text.stack}
          </Button>
        ) : null}
      </div>
      {row.stack ? (
        <pre
          id={`${id}-detalle`}
          hidden={!open}
          className="m-0 overflow-x-auto rounded-md bg-muted p-2 text-xs break-words whitespace-pre-wrap @lg:col-span-2"
        >
          {row.stack}
        </pre>
      ) : null}
    </li>
  );
}

/** compact es la forma de Sitio, con renglones sueltos y el botón junto al título. Sin ella queda como en el ENARM */
export function ClientErrorsCard({ compact = false }: { compact?: boolean }) {
  const text = adminText.clientErrors;
  const linked = useCloud((store) => store.state.status === 'linked');
  const [state, setState] = useState<State>({ status: 'loading' });
  // Cada vez que cambia, se vuelven a leer los errores
  const [round, setRound] = useState(0);
  const [told, setTold] = useState(false);

  useEffect(() => {
    if (!linked) return;
    let stopped = false;
    void loadCloud()
      .then((cloud) => (cloud ? fetchClientErrors(cloud) : null))
      .then((rows) => {
        if (!stopped) setState(rows ? { status: 'ready', rows } : { status: 'failed' });
      });
    return () => {
      stopped = true;
    };
  }, [linked, round]);

  const refresh = (
    <Button
      variant="secondary"
      size="sm"
      disabled={state.status === 'loading'}
      onClick={() => {
        setState({ status: 'loading' });
        setRound((value) => value + 1);
      }}
    >
      {text.refresh}
    </Button>
  );

  return (
    <Card aria-labelledby="errores-navegador-titulo">
      <CardHeader>
        {compact ? (
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1">
              <CardTitle id="errores-navegador-titulo">{text.title}</CardTitle>
              <InfoToggle
                label={text.about}
                open={told}
                controls="errores-navegador-que-son"
                onToggle={() => {
                  setTold(!told);
                }}
              />
            </span>
            {linked ? refresh : null}
          </div>
        ) : (
          <CardTitle id="errores-navegador-titulo">{text.title}</CardTitle>
        )}
        {/* En Sitio lo del permiso y los topes se abre, para que la lista se lea primero */}
        <CardDescription id="errores-navegador-que-son" hidden={compact && !told}>
          {text.description}
        </CardDescription>
      </CardHeader>
      {!linked ? (
        <p className="text-sm text-fg-muted">{text.needsCloud}</p>
      ) : (
        <div className={cn('flex flex-col gap-3', compact && '@container')}>
          {compact ? null : <div>{refresh}</div>}
          <p role="status" className={cn('text-sm text-fg-muted', compact && 'empty:hidden')}>
            {state.status === 'loading'
              ? text.loading
              : state.status === 'failed'
                ? text.failed
                : state.rows.length === 0
                  ? compact
                    ? text.emptyShort
                    : text.empty
                  : ''}
          </p>
          {state.status === 'ready' && state.rows.length > 0 ? (
            <ul className={cn('flex flex-col', !compact && 'gap-2')}>
              {state.rows.map((row) =>
                compact ? (
                  <CompactError key={`${row.day}-${row.fingerprint}`} row={row} />
                ) : (
                  <li
                    key={`${row.day}-${row.fingerprint}`}
                    className="flex flex-col gap-1 rounded-md border border-line p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={KIND_BADGE[row.kind]}>{text.kinds[row.kind]}</Badge>
                      <Badge variant="neutral">{text.times(row.occurrences)}</Badge>
                    </div>
                    <p className="break-words font-medium">{row.message}</p>
                    <p className="text-fg-muted">
                      {text.meta(row.screen, row.version, formatDateTime(row.last_seen))}
                    </p>
                    {row.stack ? (
                      <details>
                        <summary className="cursor-pointer text-fg-muted">{text.stack}</summary>
                        <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2 text-xs">
                          {row.stack}
                        </pre>
                      </details>
                    ) : null}
                  </li>
                ),
              )}
            </ul>
          ) : null}
        </div>
      )}
    </Card>
  );
}
