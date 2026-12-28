// Sin contraseña todavía, en Personas. Las cuentas que llegaron del sitio anterior y que no han creado su contraseña, con
// el conteo a la vista y la lista por páginas al abrirla (migración 20270122000005_opening_tools.sql). Solo se consulta.
// Esta lista no manda correos. El correo de bienvenida masivo pide el sí de Ricardo y sale de su terminal. Para reenviar a
// una sola persona el enlace de crear contraseña, el administrador abre su ficha (PersonPasswordLink), que pide confirmar
// y manda el mismo correo de recuperar contraseña que el alumno podría pedir solo. El correo se puede copiar. Mientras el servidor no tenga la función, dice que llega con la próxima
// actualización
import { useState } from 'react';
import type {
  OpeningToolsApi,
  PendingAccount,
  PendingAccountsPage,
} from '@/data/admin/openingTools';
import { migrationLaneText } from '@/i18n/lanes/migration';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { ActionNote } from '../CourseAdminShared';
import { showDate, showDay } from '../courseAdminDates';
import { TablePages } from '../TablePages';
import { FIRST_SIZE } from '../pageList';
import { type OpeningLoad, useOpeningLoad } from './useOpeningLoad';

const text = openingToolsText;
const copy = text.pending;

export function PendingPasswords({
  api,
  onLoaded,
}: {
  api: OpeningToolsApi;
  /** Avisa si el servidor ya tiene las herramientas, para que Dar acceso a varios no se ofrezca antes de tiempo */
  onLoaded?: (ready: boolean) => void;
}) {
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<number>(FIRST_SIZE);
  const { state, busy, reload } = useOpeningLoad<PendingAccountsPage>(
    () => api.withoutPassword(page, size),
    `${String(page)} ${String(size)}`,
    (result) => {
      onLoaded?.(result.ok || result.reason !== 'unavailable');
    },
  );

  return (
    <Disclosure
      lazy
      title={copy.title}
      summary={summaryOf(state)}
      bodyClassName="flex flex-col gap-3"
    >
      <PendingBody
        state={state}
        busy={busy}
        page={page}
        size={size}
        onRetry={reload}
        onPage={setPage}
        onSize={(next) => {
          setSize(next);
          setPage(0);
        }}
      />
    </Disclosure>
  );
}

function summaryOf(state: OpeningLoad<PendingAccountsPage>): string | undefined {
  if (state.status === 'ready') return copy.summary(state.value.total);
  if (state.status === 'failed' && state.reason === 'unavailable') return text.unavailableSummary;
  return undefined;
}

function PendingBody({
  state,
  busy,
  page,
  size,
  onRetry,
  onPage,
  onSize,
}: {
  state: OpeningLoad<PendingAccountsPage>;
  busy: boolean;
  page: number;
  size: number;
  onRetry: () => void;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
}) {
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  if (state.status === 'loading') return <LoadingState label={copy.loading} />;
  if (state.status === 'failed') {
    if (state.reason === 'unavailable') return <p className="m-0 text-sm">{text.unavailable}</p>;
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {state.reason === 'forbidden' ? text.forbidden : text.failed}
        </p>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {text.retry}
        </Button>
      </div>
    );
  }

  const { rows, total } = state.value;
  const copyText = async (value: string, done: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNote({ kind: 'ok', text: done });
    } catch {
      setNote({ kind: 'error', text: copy.copyFailed });
    }
  };
  const columns: ResultColumn<PendingAccount>[] = [
    {
      id: 'cuenta',
      header: copy.colAccount,
      title: true,
      cell: (row) => row.alias ?? copy.noAlias,
    },
    {
      id: 'correo',
      header: copy.colEmail,
      // Se puede seleccionar a mano si el navegador no deja copiar
      cell: (row) => <span className="break-all select-all">{row.email}</span>,
    },
    { id: 'creada', header: copy.colCreated, cell: (row) => showDay(row.createdAt) },
    {
      id: 'enlace',
      header: copy.colLink,
      cell: (row) => (row.linkSentAt ? copy.linkSent(showDate(row.linkSentAt)) : copy.linkNever),
    },
    {
      id: 'ingreso',
      header: copy.colLast,
      cell: (row) => (row.lastSignInAt ? showDate(row.lastSignInAt) : copy.neverIn),
    },
    {
      id: 'acciones',
      header: copy.colActions,
      actions: true,
      cell: (row) => (
        <>
          <Button
            variant="secondary"
            size="sm"
            aria-label={copy.copyFor(row.alias ?? row.email)}
            onClick={() => void copyText(row.email, copy.copied(row.email))}
          >
            {copy.copy}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label={copy.stepsFor(row.alias ?? row.email)}
            onClick={() => {
              const url = `${window.location.origin}${migrationLaneText.paths.createPassword}`;
              void copyText(copy.message(url, row.email), copy.stepsCopied);
            }}
          >
            {copy.steps}
          </Button>
        </>
      ),
    },
  ];

  return (
    <>
      <p className="m-0 text-sm text-fg-muted">{copy.intro}</p>
      {total === 0 ? <p className="m-0 text-sm">{copy.empty}</p> : null}
      <ActionNote note={note} />
      {rows.length > 0 ? (
        <>
          <ResultTable
            caption={copy.caption}
            rows={rows}
            rowKey={(row) => row.userId}
            columns={columns}
          />
          <TablePages
            page={page}
            size={size}
            total={total}
            disabled={busy}
            onPage={onPage}
            onSize={onSize}
          />
          <p className="m-0 text-sm text-fg-muted">{copy.linkNote}</p>
          <p className="m-0 text-sm text-fg-muted">{copy.googleNote}</p>
        </>
      ) : null}
    </>
  );
}
