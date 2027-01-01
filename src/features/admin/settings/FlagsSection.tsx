// Lo de adentro de la pestaña Funciones, en Ajustes. Cada bandera de lanzamiento que aplica a esta construcción, con su
// nombre, lo que hace y cómo está. Prender o apagar pide confirmar y pasa por una función de la base que acepta solo esta
// lista y deja su renglón en la bitácora. Si el servidor todavía no tiene esa función, todo se ve y nada se cambia
import { Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { writeStoredFlags, type StoredFlags } from '@/config/featureFlags';
import type { AdminSettingsApi } from '@/data/admin/settings/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { cn } from '@/ui/cn';
import { TextField } from '@/ui/components/field';
import { FilterChip } from '@/ui/components/filter-chip';
import { Switch } from '@/ui/components/switch';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice } from '../CourseAdminShared';
import { failureText, useActionNote, useCourseAdminLoad } from '../courseAdminState';
import { InfoToggle } from '../InfoToggle';
import { flagRows, type FlagGroup, type FlagRow } from './flagCatalog';

const copy = adminSettingsText.flags;

/** En qué columna va cada grupo, para que las tres midan parecido. El tipo obliga a ponerle columna a un grupo nuevo */
const COLUMN_OF: Record<FlagGroup, 0 | 1 | 2> = {
  access: 0,
  store: 0,
  invites: 0,
  study: 1,
  service: 1,
  community: 2,
};
const COLUMNS = [0, 1, 2].map((column) =>
  (Object.keys(COLUMN_OF) as FlagGroup[]).filter((group) => COLUMN_OF[group] === column),
);

/** Sin acentos ni mayúsculas, para buscar */
const plain = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

export function FlagsSection({
  api,
  writable,
  onUnavailable,
}: {
  api: Pick<AdminSettingsApi, 'readFlags' | 'setFlag'>;
  /** false cuando ya se supo que el servidor no tiene las funciones para guardar */
  writable: boolean;
  onUnavailable: () => void;
}) {
  const flags = useCourseAdminLoad(() => api.readFlags(), 'flags');
  // Lo que regresó la última escritura. Manda sobre lo leído al abrir
  const [saved, setSaved] = useState<StoredFlags | null>(null);
  const [asking, setAsking] = useState<FlagRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { note, setNote } = useActionNote();
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<'all' | 'on' | 'off'>('all');
  const [hidden, setHidden] = useState(false);
  const noteBox = useRef<HTMLDivElement>(null);
  // Con un filtro puesto, el renglón guardado puede salir de la lista y llevarse el foco. Entonces pasa al aviso
  useEffect(() => {
    if (note?.kind === 'ok' && document.activeElement === document.body) noteBox.current?.focus();
  }, [note]);

  if (flags.state.status === 'loading') return <LoadingState />;
  if (flags.state.status === 'failed') {
    return <FailureNotice failure={flags.state.failure} onRetry={flags.reload} />;
  }
  const groups = flagRows(saved ?? flags.state.value);

  // Una que el servidor lee por su cuenta y no tiene guardada está apagada para él, aunque la app la muestre prendida.
  // Lo que se ofrece entonces es prenderla, que la guarda
  const isOn = (row: FlagRow) => row.enabled && !row.serverUnsaved;

  const confirm = async (row: FlagRow) => {
    const next = !isOn(row);
    setBusy(true);
    setError(null);
    const result = await api.setFlag(row.flag, next);
    setBusy(false);
    if (result.ok) {
      setSaved(result.value);
      // La copia de este navegador queda igual que el servidor, que es de donde lee toda la app. Sin esto el admin
      // seguiría viendo el valor de antes en su propia sesión hasta la siguiente sincronización
      writeStoredFlags(result.value);
      setAsking(null);
      setNote({
        kind: 'ok',
        text: `${(next ? copy.turnedOn : copy.turnedOff)(row.name)} ${copy.reloadHint}`,
      });
      return;
    }
    if (result.reason === 'unavailable') {
      setAsking(null);
      onUnavailable();
      return;
    }
    setError(failureText(result));
  };

  // Otra búsqueda deja atrás la confirmación abierta, para que nadie confirme algo que ya no ve. Mientras se guarda no se
  // puede buscar, para que un error salga en un renglón que sigue a la vista
  const narrow = () => {
    setAsking(null);
    setError(null);
  };
  const rows = groups.flatMap((group) => group.rows);
  const counts = { all: rows.length, on: rows.filter(isOn).length };
  const words = plain(query);
  const matches = (row: FlagRow) =>
    (show === 'all' || (show === 'on') === isOn(row)) &&
    (words === '' || plain(`${row.name} ${row.what}`).includes(words));
  const columns = COLUMNS.map((ids) =>
    ids.flatMap((id) => {
      const group = groups.find((entry) => entry.group === id);
      const found = group?.rows.filter(matches) ?? [];
      return group && found.length > 0 ? [{ ...group, rows: found }] : [];
    }),
  ).filter((column) => column.length > 0);

  return (
    <div className="@container flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <TextField
          label={copy.search}
          labelHidden
          icon={<Search aria-hidden className="size-4" />}
          type="search"
          placeholder={copy.search}
          autoComplete="off"
          className="w-full @2xl:w-72"
          value={query}
          disabled={busy}
          onChange={(event) => {
            narrow();
            setQuery(event.currentTarget.value);
          }}
        />
        {/* contents, para que el botón de información siga a los filtros también cuando pasan a otra línea */}
        <div role="group" aria-label={copy.filter} className="contents">
          {(
            [
              ['all', copy.all, counts.all],
              ['on', copy.onOnes, counts.on],
              ['off', copy.offOnes, counts.all - counts.on],
            ] as const
          ).map(([id, label, count]) => (
            <FilterChip
              key={id}
              className="min-h-touch disabled:opacity-50 @2xl:min-h-10"
              disabled={busy}
              pressed={show === id}
              count={count}
              onPressedChange={() => {
                narrow();
                setShow(id);
              }}
            >
              {label}
            </FilterChip>
          ))}
        </div>
        <InfoToggle
          label={copy.aboutHidden}
          open={hidden}
          controls="funciones-que-faltan"
          onToggle={() => {
            setHidden(!hidden);
          }}
        />
      </div>
      <p
        id="funciones-que-faltan"
        hidden={!hidden}
        className="m-0 max-w-prose text-sm text-fg-muted"
      >
        {copy.hiddenNote}
      </p>
      <div ref={noteBox} tabIndex={-1}>
        <ActionNote note={note} />
      </div>
      {columns.length === 0 ? (
        <div role="status" className="flex flex-col gap-1 py-6 text-center">
          <p className="m-0 font-semibold text-fg">{copy.noneTitle}</p>
          <p className="m-0 text-sm text-fg-muted">{copy.noneHint}</p>
        </div>
      ) : (
        <div
          className={cn(
            'grid gap-x-8 gap-y-5 @2xl:grid-cols-2 @4xl:grid-cols-3',
            // En dos columnas la primera, que es la más alta, ocupa los dos renglones y la tercera sube debajo de la segunda
            columns.length === 3 && '@2xl:@max-4xl:grid-rows-[auto_1fr]',
          )}
        >
          {columns.map((column, index) => (
            <div
              key={column[0]?.group}
              className={cn(
                'flex min-w-0 flex-col gap-5',
                columns.length === 3 && index === 0 && '@2xl:@max-4xl:row-span-2',
              )}
            >
              {column.map((group) => (
                <section key={group.group} aria-labelledby={`funciones-${group.group}`}>
                  <h3 id={`funciones-${group.group}`} className="m-0 pb-1 text-base font-bold">
                    {group.title}
                  </h3>
                  <ul className="m-0 flex list-none flex-col p-0">
                    {group.rows.map((row) => (
                      <FlagItem
                        key={row.flag}
                        row={row}
                        on={isOn(row)}
                        disabled={busy || !writable}
                        onAsk={() => {
                          setNote(null);
                          setError(null);
                          setAsking(row);
                        }}
                      >
                        {asking?.flag === row.flag ? (
                          <ConfirmPanel
                            title={(isOn(row) ? copy.confirmOffTitle : copy.confirmOnTitle)(
                              row.name,
                            )}
                            body={isOn(row) ? copy.confirmOff : copy.confirmOn}
                            confirmLabel={isOn(row) ? copy.turnOff : copy.turnOn}
                            tone={isOn(row) ? 'danger' : 'primary'}
                            busy={busy}
                            error={error}
                            onConfirm={() => {
                              void confirm(row);
                            }}
                            onCancel={() => {
                              setAsking(null);
                              setError(null);
                            }}
                          >
                            {row.warning ? (
                              <p className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
                                {row.warning}
                              </p>
                            ) : null}
                          </ConfirmPanel>
                        ) : null}
                      </FlagItem>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Un renglón con su interruptor. Lo que hace la función se abre con el botón de información y mientras se confirma el
 * cambio, para que la lista se recorra de un vistazo. El interruptor no se mueve hasta confirmar
 */
function FlagItem({
  row,
  on,
  disabled,
  onAsk,
  children,
}: {
  row: FlagRow;
  on: boolean;
  disabled: boolean;
  onAsk: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const nameId = `funcion-${row.flag}`;
  const aboutId = `${nameId}-que-hace`;
  const told = open || children !== null;
  return (
    <li className="flex flex-col gap-2 border-t border-line py-1">
      <div className="flex min-h-touch items-center justify-between gap-3 @2xl:min-h-10">
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1">
            <span id={nameId} className="min-w-0 text-sm font-semibold break-words text-fg">
              {row.name}
            </span>
            <InfoToggle
              label={copy.about(row.name)}
              open={told}
              controls={aboutId}
              onToggle={() => {
                setOpen(!open);
              }}
            />
          </span>
        </span>
        <Switch
          labelledBy={nameId}
          describedBy={aboutId}
          checked={on}
          disabled={disabled}
          onChange={onAsk}
        />
      </div>
      <p id={aboutId} hidden={!told} className="m-0 pb-2 text-sm text-fg-muted">
        {row.what}
        {row.serverUnsaved ? ` ${copy.serverUnsaved}.` : row.stored ? null : ` ${copy.factory}.`}
      </p>
      {children}
    </li>
  );
}
