// Apartado Transcripción del editor de clase (docs/TRANSCRIPCION.md), tras la bandera lessonTranscript y con carga
// diferida. El instructor sube un VTT o un SRT, o pega el texto, revisa cada frase con su minuto, guarda el borrador y
// publica o regresa a borrador. Leer el archivo es del navegador (motor transcript). Guardar y publicar son funciones
// de la base que vuelven a validar todo. Los errores se explican con el hint de la base
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  transcriptEditorApi,
  type EditorTranscript,
  type TranscriptEditorApi,
  type TranscriptEditorResult,
} from '@/data/instructor/transcript';
import { formatLessonClock } from '@/engines/lessonMoments';
import {
  findCueProblem,
  formatFromFileName,
  parseTimestamp,
  parseTranscript,
  TRANSCRIPT_LIMITS,
  type TranscriptCue,
  type TranscriptParseResult,
} from '@/engines/transcript';
import { UnsavedChangesAlert } from '@/features/shared/UnsavedChangesAlert';
import { transcriptEditorLaneText } from '@/i18n/lanes/transcriptEditor';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextAreaField, SelectField, TextField } from '@/ui/components/field';
import { FileChooser } from '@/ui/components/file-chooser';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, Panel } from './InstructorShared';
import { text } from './instructorState';
import { useUnsavedChanges } from './useUnsavedChanges';

const copy = transcriptEditorLaneText;
const PAGE_SIZE = 50;
/** El archivo más grande que se lee, en bytes */
const MAX_FILE_BYTES = 3 * 1024 * 1024;

/** Una frase en edición. El minuto va como se escribe, y el fin se conserva del archivo */
interface DraftCue {
  key: number;
  start: string;
  end: number;
  text: string;
}

type Note = { kind: 'ok' | 'error'; text: string } | null;

/** Lo leído, con la llave de lo que se pidió. Otra llave es que todavía se está cargando */
type Loaded = { key: string } & (
  | { status: 'failed'; result: Extract<TranscriptEditorResult<unknown>, { ok: false }> }
  | { status: 'ready'; transcript: EditorTranscript | null }
);

/** El texto de una falla de la base, con su hint si lo conoce */
function transcriptFailureText(
  result: Extract<TranscriptEditorResult<unknown>, { ok: false }>,
): string {
  if (result.hint) return copy.hints[result.hint];
  return copy.failed[result.reason];
}

let nextKey = 1;
const toDraft = (cues: readonly TranscriptCue[]): DraftCue[] =>
  cues.map((cue) => ({
    key: nextKey++,
    start: formatLessonClock(cue.start) + fraction(cue.start),
    end: cue.end,
    text: cue.text,
  }));

/** Las décimas del inicio, para no perderlas al pasar por el reloj de m:ss */
function fraction(seconds: number): string {
  const rest = Math.round((seconds - Math.floor(seconds)) * 1000);
  return rest === 0 ? '' : `.${String(rest).padStart(3, '0').replace(/0+$/, '')}`;
}

/** El texto del primer problema de la lista */
function problemText(problem: NonNullable<ReturnType<typeof findCueProblem>>): string {
  switch (problem.problem) {
    case 'none_left':
      return copy.problems.none_left;
    case 'too_many':
      return copy.problems.too_many;
    default:
      return copy.problems[problem.problem](problem.index);
  }
}

/** Las frases en edición, listas para guardar. Un minuto que no se entiende queda como NaN y lo señala la revisión */
function toCues(draft: readonly DraftCue[]): { start: number; end: number; text: string }[] {
  return draft.map((cue) => {
    const start = parseTimestamp(cue.start) ?? Number.NaN;
    return {
      start,
      end: Number.isFinite(start) ? Math.max(start, cue.end) : cue.end,
      text: cue.text,
    };
  });
}

export function TranscriptSection({
  lessonId,
  parts,
  api = transcriptEditorApi,
}: {
  lessonId: string;
  /** Las partes de video que tiene la clase. Sin video se ofrece la parte 1 */
  parts: readonly number[];
  api?: TranscriptEditorApi;
}) {
  const options = useMemo(() => {
    const unique = [...new Set(parts.filter((part) => part >= 1 && part <= 20))].sort(
      (a, b) => a - b,
    );
    return unique.length > 0 ? unique : [1];
  }, [parts]);
  const [part, setPart] = useState(options[0] ?? 1);
  const [tick, setTick] = useState(0);
  const requestKey = `${lessonId}:${String(part)}:${String(tick)}`;
  const [stored, setLoaded] = useState<Loaded | null>(null);
  const loaded = stored?.key === requestKey ? stored : { status: 'loading' as const };
  // El aviso de lo último que salió bien. Sobrevive a la nueva lectura, que vuelve a montar el editor
  const [flash, setFlash] = useState<Note>(null);
  // Cada parte tiene su propia transcripción. Cambiar de parte con cambios sin guardar pregunta antes
  const [unsaved, setUnsaved] = useState(false);
  const [asked, setAsked] = useState<number | null>(null);
  const showPart = (value: number) => {
    setFlash(null);
    setPart(value);
  };
  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  });

  useEffect(() => {
    let stopped = false;
    const key = `${lessonId}:${String(part)}:${String(tick)}`;
    void apiRef.current.get(lessonId, part).then((result) => {
      if (stopped) return;
      setLoaded(
        result.ok
          ? { key, status: 'ready', transcript: result.value }
          : { key, status: 'failed', result },
      );
    });
    return () => {
      stopped = true;
    };
  }, [lessonId, part, tick]);

  return (
    <Panel title={copy.title} description={copy.description}>
      {options.length > 1 ? (
        <SelectField
          label={copy.partLabel}
          value={String(part)}
          options={options.map((value) => ({
            value: String(value),
            label: copy.partOption(value),
          }))}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (unsaved) setAsked(value);
            else showPart(value);
          }}
        />
      ) : null}
      <UnsavedChangesAlert
        open={asked !== null}
        text={{ ...text.unsaved, body: copy.switchBody, leave: copy.switchLeave }}
        onStay={() => {
          setAsked(null);
        }}
        onLeave={() => {
          setAsked(null);
          if (asked !== null) showPart(asked);
        }}
      />
      {loaded.status === 'loading' ? <LoadingState label={copy.loading} /> : null}
      {loaded.status === 'failed' ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
            {transcriptFailureText(loaded.result)}
          </p>
          {loaded.result.reason === 'unavailable' ? null : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setTick((value) => value + 1);
              }}
            >
              {copy.retry}
            </Button>
          )}
        </div>
      ) : null}
      {loaded.status === 'ready' ? (
        <TranscriptEditor
          key={`${lessonId}-${String(part)}-${String(tick)}`}
          api={api}
          lessonId={lessonId}
          part={part}
          transcript={loaded.transcript}
          initialNote={flash}
          onDirty={setUnsaved}
          onSaved={(message) => {
            setFlash({ kind: 'ok', text: message });
            setTick((value) => value + 1);
          }}
        />
      ) : null}
    </Panel>
  );
}

function TranscriptEditor({
  api,
  lessonId,
  part,
  transcript,
  initialNote,
  onDirty,
  onSaved,
}: {
  api: TranscriptEditorApi;
  lessonId: string;
  part: number;
  transcript: EditorTranscript | null;
  initialNote: Note;
  /** Si hay cambios sin guardar. Al desmontarse ya no los hay */
  onDirty: (dirty: boolean) => void;
  /** Vuelve a leer lo guardado y anuncia el mensaje */
  onSaved: (message: string) => void;
}) {
  const fileLabelId = useId();
  const [draft, setDraft] = useState<DraftCue[]>(() => toDraft(transcript?.cues ?? []));
  /** upload si lo que hay en pantalla vino de un archivo o de texto pegado, edit si es una corrección */
  const [source, setSource] = useState<'upload' | 'edit'>(transcript ? 'edit' : 'upload');
  const [dirty, setDirty] = useState(false);
  // Frases leídas de un archivo o corregidas a mano y sin guardar. Salir de la página pregunta antes, y la clase sabe
  // que va a medias. Al guardar el editor se vuelve a montar con lo guardado y deja de avisar
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirty(dirty);
    return () => {
      onDirty(false);
    };
  }, [dirty, onDirty]);
  const [file, setFile] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(initialNote);
  // Una transcripción sin corregir se puede marcar como revisada aunque no se cambie nada
  const canMarkReviewed = transcript !== null && !transcript.corrected && source === 'edit';

  const pages = Math.max(1, Math.ceil(draft.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const visible = draft.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const applyParsed = (result: TranscriptParseResult) => {
    if (!result.ok) {
      setNote({ kind: 'error', text: copy.parseErrors[result.error] });
      return;
    }
    setDraft(toDraft(result.cues));
    setSource('upload');
    setDirty(true);
    setPage(0);
    setNote({ kind: 'ok', text: copy.parsed(result.cues.length, result.skipped) });
  };

  const readFile = async (chosen: File | undefined) => {
    setNote(null);
    if (!chosen) return;
    setFile(chosen.name);
    if (chosen.size > MAX_FILE_BYTES) {
      setNote({ kind: 'error', text: copy.fileTooBig });
      return;
    }
    try {
      applyParsed(parseTranscript(await chosen.text(), formatFromFileName(chosen.name)));
    } catch {
      setNote({ kind: 'error', text: copy.fileUnreadable });
    }
  };

  const change = (key: number, patch: Partial<Pick<DraftCue, 'start' | 'text'>>) => {
    setDraft((current) => current.map((cue) => (cue.key === key ? { ...cue, ...patch } : cue)));
    setDirty(true);
  };

  const remove = (key: number) => {
    setDraft((current) => current.filter((cue) => cue.key !== key));
    setDirty(true);
  };

  const add = () => {
    const last = draft.at(-1);
    const start = last ? (parseTimestamp(last.start) ?? 0) + 2 : 0;
    const at = Math.min(start, TRANSCRIPT_LIMITS.maxSeconds);
    setDraft((current) => [
      ...current,
      { key: nextKey++, start: formatLessonClock(at), end: at + 2, text: '' },
    ]);
    setDirty(true);
    setPage(Math.floor(draft.length / PAGE_SIZE));
  };

  const save = async () => {
    setNote(null);
    const cues = toCues(draft);
    const problem = findCueProblem(cues);
    if (problem) {
      setNote({ kind: 'error', text: problemText(problem) });
      if (problem.index >= 0) setPage(Math.floor(problem.index / PAGE_SIZE));
      return;
    }
    setBusy(true);
    const result = await api.save(lessonId, part, cues, source);
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: transcriptFailureText(result) });
      return;
    }
    onSaved(source === 'edit' ? copy.savedEdit : copy.saved);
  };

  const publish = async (value: boolean) => {
    setNote(null);
    setBusy(true);
    const result = await api.publish(lessonId, part, value);
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: transcriptFailureText(result) });
      return;
    }
    onSaved(value ? copy.publishedNote : copy.unpublishedNote);
  };

  return (
    <div className="flex flex-col gap-4">
      {transcript ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={transcript.published ? 'success' : 'neutral'}>
              {transcript.published ? copy.state.published : copy.state.draft}
            </Badge>
            <Badge variant={transcript.corrected ? 'success' : 'warning'}>
              {transcript.corrected ? copy.state.corrected : copy.state.uncorrected}
            </Badge>
            {transcript.videoChanged ? (
              <Badge variant="warning">{copy.state.videoChanged}</Badge>
            ) : null}
            <span className="text-sm text-fg-muted">
              {transcript.source === 'auto' ? copy.state.sourceAuto : copy.state.sourceUpload}
            </span>
          </div>
          {/* Con el video nuevo los tiempos pueden no cuadrar. Ese aviso explica por qué regresó a borrador */}
          {transcript.videoChanged ? (
            <p className="text-sm text-fg-muted">{copy.state.videoChangedHint}</p>
          ) : transcript.corrected ? null : (
            <p className="text-sm text-fg-muted">{copy.state.uncorrectedHint}</p>
          )}
        </div>
      ) : (
        <p className="text-sm text-fg-muted">{copy.state.none}</p>
      )}

      <ActionNote note={note} />

      <section aria-labelledby={`${fileLabelId}-subir`} className="flex flex-col gap-3">
        <h3 id={`${fileLabelId}-subir`} className="font-semibold text-heading">
          {copy.importTitle}
        </h3>
        {transcript ? <p className="text-sm text-fg-muted">{copy.replaceWarning}</p> : null}
        <div className="flex flex-col gap-1">
          <span id={fileLabelId} className="font-semibold">
            {copy.fileLabel}
          </span>
          <FileChooser
            id={`${fileLabelId}-archivo`}
            labelledBy={fileLabelId}
            describedBy={`${fileLabelId}-ayuda`}
            accept=".vtt,.srt,.txt,text/vtt,text/plain,application/x-subrip"
            disabled={busy}
            fileName={file}
            chooseText={copy.fileChoose}
            emptyText={copy.fileNone}
            onChoose={readFile}
          />
          <p id={`${fileLabelId}-ayuda`} className="text-sm text-fg-muted">
            {copy.fileHint}
          </p>
        </div>
        <TextAreaField
          label={copy.pasteLabel}
          hint={copy.pasteHint}
          value={pasted}
          rows={4}
          onChange={(event) => {
            setPasted(event.target.value);
          }}
        />
        <div>
          <Button
            variant="secondary"
            disabled={busy || pasted.trim() === ''}
            onClick={() => {
              setNote(null);
              applyParsed(parseTranscript(pasted));
            }}
          >
            {copy.pasteRead}
          </Button>
        </div>
      </section>

      {draft.length > 0 ? (
        <section aria-labelledby={`${fileLabelId}-lista`} className="flex flex-col gap-3">
          <h3 id={`${fileLabelId}-lista`} className="font-semibold text-heading">
            {copy.listTitle(draft.length)}
          </h3>
          <ol aria-label={copy.listLabel} className="m-0 flex list-none flex-col gap-3 p-0">
            {visible.map((cue, offset) => {
              const index = safePage * PAGE_SIZE + offset;
              return (
                <li
                  key={cue.key}
                  className="flex flex-col gap-2 rounded-lg bg-muted p-3 sm:flex-row sm:items-start"
                >
                  <TextField
                    className="sm:w-32"
                    label={copy.startLabel(index)}
                    hint={copy.startHint}
                    value={cue.start}
                    inputMode="numeric"
                    maxLength={12}
                    onChange={(event) => {
                      change(cue.key, { start: event.target.value });
                    }}
                  />
                  <TextAreaField
                    className="min-w-0 flex-1"
                    label={copy.textLabel(index)}
                    value={cue.text}
                    rows={2}
                    maxLength={TRANSCRIPT_LIMITS.maxSegmentChars}
                    onChange={(event) => {
                      change(cue.key, { text: event.target.value });
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="self-start sm:mt-7"
                    aria-label={copy.removeFor(index)}
                    onClick={() => {
                      remove(cue.key);
                    }}
                  >
                    {copy.remove}
                  </Button>
                </li>
              );
            })}
          </ol>
          {pages > 1 ? (
            <nav aria-label={copy.listLabel} className="flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                size="sm"
                disabled={safePage === 0}
                onClick={() => {
                  setPage(safePage - 1);
                }}
              >
                {copy.previous}
              </Button>
              <span className="text-sm text-fg-muted" aria-live="polite">
                {copy.pageLabel(
                  safePage * PAGE_SIZE + 1,
                  Math.min(draft.length, (safePage + 1) * PAGE_SIZE),
                  draft.length,
                )}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={safePage >= pages - 1}
                onClick={() => {
                  setPage(safePage + 1);
                }}
              >
                {copy.next}
              </Button>
            </nav>
          ) : null}
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          disabled={busy || draft.length >= TRANSCRIPT_LIMITS.maxSegments}
          onClick={add}
        >
          {copy.add}
        </Button>
      </div>

      {dirty ? <p className="text-sm font-medium text-fg">{copy.unsaved}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={busy || (!dirty && !canMarkReviewed) || draft.length === 0}
          onClick={() => void save()}
        >
          {busy ? copy.saving : source === 'edit' ? copy.saveEdit : copy.saveUpload}
        </Button>
        {dirty && transcript ? (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setDraft(toDraft(transcript.cues));
              setSource('edit');
              setDirty(false);
              setNote(null);
            }}
          >
            {copy.discard}
          </Button>
        ) : null}
        {transcript ? (
          <Button
            variant="secondary"
            disabled={busy || dirty}
            aria-describedby={dirty ? `${fileLabelId}-publicar` : undefined}
            onClick={() => void publish(!transcript.published)}
          >
            {transcript.published ? copy.unpublish : copy.publish}
          </Button>
        ) : null}
      </div>
      {dirty && transcript ? (
        <p id={`${fileLabelId}-publicar`} className="text-sm text-fg-muted">
          {copy.saveBeforePublish}
        </p>
      ) : null}
    </div>
  );
}
