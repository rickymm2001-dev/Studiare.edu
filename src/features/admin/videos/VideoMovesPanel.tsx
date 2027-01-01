// Pasar los videos a Bunny, desde un enlace al pie de la lista de Cursos y precios que abre un cajón. Se eligen los originales, se reconocen por su título y se suben uno por
// uno del navegador a Bunny. Cada clase conserva su video de YouTube hasta que el nuevo está listo, y se puede regresar.
// Los archivos y la lista se leen en este navegador. La lista nunca se sube
import { Clapperboard } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { videoMovesApi, type VideoMovesApi } from '@/data/admin/videoMoves';
import { parseVideoList } from '@/engines/videoMatch';
import { MAX_LESSON_SECONDS } from '@/engines/courseFacts';
import { useLeaveGuard } from '@/features/shared/useLeaveGuard';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { videoMovesText } from '@/i18n/lanes/videoMoves';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { FileChooser } from '@/ui/components/file-chooser';
import { ProgressBar } from '@/ui/components/progress-bar';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';
import { ActionNote } from '../CourseAdminShared';
import { useVideoMoves, type MoveRow, type MovesEnd, type MoveState } from './useVideoMoves';

const text = videoMovesText;
const showLength = panelsLaneText.instructor.lesson.videoLength;

type MoveAction = 'confirm' | 'cancel' | 'restore' | 'youtube';
type Filter = keyof typeof text.filters;
const GROUPS: Record<Exclude<Filter, 'all'>, readonly MoveState[]> = {
  todo: ['youtube', 'ready', 'queued', 'reverted'],
  moving: ['uploading', 'processing'],
  attention: ['review', 'failed', 'uploadFailed', 'rejected'],
  moved: ['live'],
};
const FILTERS = Object.keys(text.filters) as Filter[];

/** Una duración guardada que ninguna clase tiene. null si no hay */
const oddLength = ({ move }: MoveRow): number | null =>
  [move.durationSeconds, move.lessonSeconds].find(
    (seconds) => seconds !== null && seconds > MAX_LESSON_SECONDS,
  ) ?? null;

function stateText({ state, move, file }: MoveRow): string {
  if (state === 'ready') return text.states.ready(file?.name ?? '');
  if (state === 'review') {
    return move.measuredSeconds === null || move.expectedSeconds === null
      ? text.states.reviewUnknown
      : text.states.review(showLength(move.measuredSeconds), showLength(move.expectedSeconds));
  }
  return text.states[state];
}

function endNote(end: MovesEnd): { kind: 'ok' | 'error'; text: string } {
  if (end === 'done') return { kind: 'ok', text: text.done };
  if (end === 'stopped') return { kind: 'ok', text: text.stopped };
  return { kind: 'error', text: text.blocked[end] };
}

export function VideoMovesPanel(props: { api?: VideoMovesApi; retryDelay?: number }) {
  const [open, setOpen] = useState(false);
  // No se pregunta nada hasta abrirlo. Después se queda puesto, para que cerrar el cajón no corte lo que va subiendo
  const [used, setUsed] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="-ml-3 self-start px-3 max-sm:min-h-touch"
        onClick={() => {
          setUsed(true);
          setOpen(true);
        }}
      >
        <Clapperboard aria-hidden />
        {text.title}
      </Button>
      {used ? (
        <VideoMoves
          {...props}
          open={open}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function VideoMoves({
  api = videoMovesApi,
  retryDelay,
  open,
  onClose,
}: {
  api?: VideoMovesApi;
  retryDelay?: number;
  open: boolean;
  onClose: () => void;
}) {
  const id = useId();
  const moves = useVideoMoves(api, retryDelay);
  const [filter, setFilter] = useState<Filter>('all');
  const [listName, setListName] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const running = moves.progress !== null;
  // Cerrar la página a media subida corta el archivo que va. El navegador pregunta antes
  useLeaveGuard(running);

  const drawer = (children: ReactNode) => (
    <>
      {/* Con el cajón cerrado, lo que va subiendo se sigue viendo junto a su enlace */}
      {!open && moves.progress ? (
        <p role="status" className="m-0 px-4 text-sm text-fg-muted">
          {text.running(moves.progress.current, moves.progress.total, moves.progress.percent)}
        </p>
      ) : null}
      <SideDrawer
        open={open}
        onClose={onClose}
        size="wide"
        icon={Clapperboard}
        title={text.title}
        hint={text.summary}
        closeLabel={text.close}
      >
        <div className="flex flex-col gap-3 text-base">{children}</div>
      </SideDrawer>
    </>
  );

  if (moves.load.status === 'loading') return drawer(<LoadingState label={text.loading} />);
  if (moves.load.status === 'failed') {
    if (moves.load.reason === 'unavailable')
      return drawer(<p className="text-sm">{text.unavailable}</p>);
    return drawer(
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {moves.load.reason === 'forbidden' ? text.forbidden : text.failed}
        </p>
        <Button variant="secondary" size="sm" onClick={moves.retryLoad}>
          {text.retry}
        </Button>
      </div>,
    );
  }

  const readList = async (file: File | undefined) => {
    if (!file) return;
    const rows = parseVideoList(await file.text());
    if (!rows) {
      setNote({ kind: 'error', text: text.listBad });
      return;
    }
    moves.setList(rows);
    setListName(file.name);
    setNote({ kind: 'ok', text: text.listRead(rows.length) });
  };
  const start = async () => {
    setNote(null);
    setStopping(false);
    await moves.start();
  };
  const act = async (row: MoveRow, action: MoveAction, what: string) => {
    setBusy(true);
    const failure = await moves.act(row.move, action);
    setBusy(false);
    setNote(
      failure === null
        ? { kind: 'ok', text: text.actionDone(what) }
        : { kind: 'error', text: text.actionFailed[failure] },
    );
  };

  const total = moves.rows.length;
  const shown = moves.rows.filter(
    (row) =>
      filter === 'all' ||
      GROUPS[filter].includes(row.state) ||
      (filter === 'attention' && oddLength(row) !== null),
  );
  const shownNote = note ?? (moves.end && !running ? endNote(moves.end) : null);

  const columns: ResultColumn<MoveRow>[] = [
    {
      id: 'clase',
      header: text.colLesson,
      title: true,
      cell: ({ move }) => (
        <>
          {text.lesson(move.lessonTitle, move.part)}
          {move.published ? null : <span className="block text-fg-muted">{text.hidden}</span>}
        </>
      ),
    },
    {
      id: 'curso',
      header: text.colCourse,
      cell: ({ move }) => `${move.subjectTitle}, ${move.blockTitle}`,
    },
    {
      id: 'duracion',
      header: text.colLength,
      cell: (row) => {
        const { durationSeconds } = row.move;
        const odd = oddLength(row);
        if (odd !== null)
          return <span className="text-danger">{text.oddLength(showLength(odd))}</span>;
        return durationSeconds === null ? text.noLength : showLength(durationSeconds);
      },
    },
    {
      id: 'estado',
      header: text.colState,
      cell: (row) => <span className="break-words">{stateText(row)}</span>,
    },
    {
      id: 'acciones',
      header: text.colActions,
      actions: true,
      cell: (row) => {
        const { key, move, state, file } = row;
        const what = text.lesson(move.lessonTitle, move.part);
        const button = (action: MoveAction, label: string, fullLabel: string) => (
          <Button
            variant="secondary"
            size="sm"
            aria-label={fullLabel}
            disabled={busy}
            onClick={() => void act(row, action, what)}
          >
            {label}
          </Button>
        );
        // Regresar depende del video que se ve hoy. Solo se espera a que termine lo que esta página está subiendo
        const idle = state !== 'uploading' && state !== 'queued';
        const chooserId = `${id}-${move.lessonId}-${String(move.part)}`;
        return (
          <>
            {state === 'review' ? (
              <>
                {/* Sin duración medida el servidor no lo pone, así que no se ofrece */}
                {move.measuredSeconds === null
                  ? null
                  : button('confirm', text.confirm, text.confirmFor(what))}
                {button('cancel', text.cancel, text.cancelFor(what))}
              </>
            ) : null}
            {state === 'processing' ? button('cancel', text.cancel, text.cancelFor(what)) : null}
            {state === 'reverted' ? button('confirm', text.again, text.againFor(what)) : null}
            {idle && move.canRestore
              ? button('restore', text.restore, text.restoreFor(what))
              : null}
            {idle && move.canYoutube
              ? button('youtube', text.youtube, text.youtubeFor(what))
              : null}
            {['youtube', 'ready', 'failed', 'uploadFailed', 'rejected', 'reverted'].includes(
              state,
            ) ? (
              <>
                <span id={`${chooserId}-nombre`} className="sr-only">
                  {text.chooseFor(what)}
                </span>
                <FileChooser
                  id={chooserId}
                  labelledBy={`${chooserId}-nombre`}
                  accept="video/*"
                  disabled={running}
                  fileName={file?.name ?? null}
                  chooseText={text.choose}
                  emptyText={text.none}
                  onChoose={(chosen) => {
                    if (chosen) moves.chooseFor(key, chosen);
                  }}
                />
              </>
            ) : null}
          </>
        );
      },
    },
  ];

  return drawer(
    <>
      <p className="text-sm text-fg-muted">{text.intro}</p>
      <p className="font-semibold">
        {text.count(moves.rows.filter(({ move }) => move.source === 'bunny').length, total)}
      </p>
      <ActionNote note={shownNote} />
      {moves.checkFailure !== null ? (
        <p role="alert" className="text-sm">
          {text.actionFailed[moves.checkFailure]}
        </p>
      ) : null}
      <div className="flex flex-col gap-1">
        <span id={`${id}-lista`} className="font-semibold">
          {text.listLabel}
        </span>
        <p id={`${id}-lista-ayuda`} className="text-sm text-fg-muted">
          {text.listHint}
        </p>
        <FileChooser
          id={`${id}-lista-archivo`}
          labelledBy={`${id}-lista`}
          describedBy={`${id}-lista-ayuda`}
          accept=".csv,text/csv"
          disabled={running}
          fileName={listName}
          chooseText={text.listChoose}
          emptyText={text.listNone}
          onChoose={readList}
        />
      </div>
      <div className="flex flex-col gap-1">
        <span id={`${id}-videos`} className="font-semibold">
          {text.filesLabel}
        </span>
        <p id={`${id}-videos-ayuda`} className="text-sm text-fg-muted">
          {text.filesHint}
        </p>
        <FileChooser
          id={`${id}-videos-archivo`}
          labelledBy={`${id}-videos`}
          describedBy={`${id}-videos-ayuda`}
          accept="video/*"
          disabled={running}
          fileName={moves.files === 0 ? null : text.filesChosen(moves.files)}
          chooseText={text.filesChoose}
          emptyText={text.filesNone}
          onChooseMany={moves.addFiles}
        />
        {moves.ready > 0 && !running ? (
          <p className="text-sm">{text.matched(moves.ready)}</p>
        ) : null}
      </div>
      {moves.unmatched.length > 0 ? (
        <div className="text-sm">
          <p className="font-semibold">{text.unmatchedTitle}</p>
          <p className="text-fg-muted">{text.unmatchedHint}</p>
          <ul className="list-disc pl-5">
            {moves.unmatched.map((name) => (
              <li key={name} className="break-all">
                {name}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {moves.progress ? (
        <>
          <ProgressBar
            value={moves.progress.percent}
            max={100}
            label={text.running(
              moves.progress.current,
              moves.progress.total,
              moves.progress.percent,
            )}
          />
          <p className="text-sm">
            {text.running(moves.progress.current, moves.progress.total, moves.progress.percent)}
          </p>
          <p className="text-sm text-fg-muted">{text.keepOpen}</p>
          <div>
            <Button
              variant="secondary"
              disabled={stopping}
              onClick={() => {
                setStopping(true);
                moves.stop();
              }}
            >
              {stopping ? text.stopping : text.stop}
            </Button>
          </div>
        </>
      ) : (
        <div>
          <Button disabled={moves.ready === 0} onClick={() => void start()}>
            {text.start(moves.ready)}
          </Button>
        </div>
      )}
      <SelectField
        className="max-w-xs"
        label={text.filterLabel}
        value={filter}
        options={FILTERS.map((value) => ({ value, label: text.filters[value] }))}
        onChange={(event) => {
          const next = FILTERS.find((value) => value === event.target.value);
          if (next) setFilter(next);
        }}
      />
      {shown.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : (
        <ResultTable
          caption={text.caption}
          rows={shown}
          rowKey={(row) => row.key}
          columns={columns}
        />
      )}
    </>,
  );
}
