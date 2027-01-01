// Los archivos PDF e imagen de una clase. Se eligen, se les pone el nombre que ve el alumno y se suben por la función
// lesson-file-upload. El navegador nunca ve la ruta de un archivo, solo su nombre y su tipo. Quitar uno pregunta antes
import { FileText, Image } from 'lucide-react';
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import { fileLimitBytes, type LessonDetail } from '@/data/instructor/instructorApi';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { TextField } from '@/ui/components/field';
import { FileChooser } from '@/ui/components/file-chooser';
import { cn } from '@/ui/cn';
import { ActionNote } from '../InstructorShared';
import { text, useActionNote } from '../instructorState';
import { useScopeBusy, useUnsavedChanges } from '../useUnsavedChanges';
import { LessonSection } from './LessonSection';

const copy = text.lesson;

/** El tope que pone el servidor */
const NAME_MAX = 120;

/** El nombre de un archivo sin su extensión, para proponerlo como el nombre que ve el alumno */
function baseName(fileName: string): string {
  const base = fileName.replace(/\.[^./\\]+$/, '').trim();
  return (base === '' ? fileName : base).slice(0, NAME_MAX);
}

// El tope depende de lo que es. Una imagen de más de su tope se rechaza aquí, sin subirla completa para que el
// servidor la rechace. El servidor decide el tipo por el contenido y vuelve a revisar el tamaño
const tooBig = (candidate: File) => candidate.size > fileLimitBytes(candidate.type);

export function FilesPanel({
  api,
  lesson,
  reload,
  sectionId,
  className,
}: {
  api: InstructorApi;
  lesson: LessonDetail;
  reload: () => void;
  sectionId?: string;
  className?: string;
}) {
  const labelId = useId();
  const inputId = `${labelId}-archivo`;
  const files = lesson.assets.filter((a) => a.kind !== 'video');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const { note, setNote } = useActionNote();
  useScopeBusy(busy);
  // Un nombre que se escribió a mano para un archivo que todavía no se sube
  useUnsavedChanges(file !== null && !busy && name.trim() !== baseName(file.name));

  // El botón de subir se va con el archivo, y el foco pasa a elegir otro
  const sent = useRef(false);
  useEffect(() => {
    if (file !== null || !sent.current) return;
    sent.current = false;
    document.getElementById(inputId)?.focus({ preventScroll: true });
  }, [file, inputId]);

  const choose = (picked: File | undefined) => {
    setNote(picked && tooBig(picked) ? { kind: 'error', text: copy.fileFailed.too_large } : null);
    const kept = picked && !tooBig(picked) ? picked : null;
    setFile(kept);
    setName(kept ? baseName(kept.name) : '');
  };

  const upload = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setNote(null);
    const result = await api.uploadLessonFile(lesson.id, file, name.trim() || baseName(file.name));
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: copy.fileFailed[result.reason] });
      return;
    }
    setNote({ kind: 'ok', text: copy.fileUploaded });
    sent.current = true;
    setFile(null);
    setName('');
    reload();
  };

  const target = files.find((f) => f.id === removing);
  const remove = async () => {
    if (!target) return;
    setBusy(true);
    const result = await api.removeLessonFile(target.id);
    setBusy(false);
    if (result.ok) {
      setRemoving(null);
      setNote({ kind: 'ok', text: copy.fileRemoved });
      reload();
      return;
    }
    setRemoveError(
      result.reason === 'rejected' ? (text.hints.last_asset ?? '') : copy.fileFailed[result.reason],
    );
  };

  return (
    <LessonSection
      title={copy.filesTitle}
      hint={copy.filesHint}
      id={sectionId}
      className={className}
    >
      <ActionNote note={note} />
      {files.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{copy.filesEmpty}</p>
      ) : (
        <ul
          aria-label={copy.filesListLabel}
          className="m-0 flex list-none flex-col divide-y divide-line p-0"
        >
          {files.map((item) => {
            const title = item.title || copy.noName;
            const Icon = item.kind === 'image' ? Image : FileText;
            return (
              <li key={item.id} className="flex items-center gap-3 py-1.5 first:pt-0 last:pb-0">
                <Icon aria-hidden className="size-4.5 shrink-0 text-fg-muted" />
                <span className="min-w-0 flex-1 leading-snug">
                  <span className="font-semibold break-words">{title}</span>{' '}
                  <span className="text-sm text-fg-muted">
                    {copy.fileKinds[item.kind] ?? item.kind}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="-mr-2 shrink-0 px-3 pointer-coarse:min-h-touch"
                  disabled={busy}
                  aria-label={copy.fileRemoveFor(title)}
                  onClick={() => {
                    setRemoveError(null);
                    setRemoving(item.id);
                  }}
                >
                  {copy.fileRemove}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={target !== undefined}
        danger
        title={copy.fileRemoveTitle}
        body={copy.fileRemoveBody(target ? target.title || copy.noName : '')}
        confirmLabel={copy.fileRemoveConfirm}
        cancelLabel={text.cancel}
        busy={busy}
        onCancel={() => {
          setRemoving(null);
        }}
        onConfirm={() => void remove()}
      >
        {removeError ? (
          <p role="alert" className="m-0 text-sm text-danger">
            {removeError}
          </p>
        ) : null}
      </ConfirmDialog>
      <form
        onSubmit={(event) => void upload(event)}
        className={cn('flex min-w-0 flex-col gap-3', file && 'rounded-lg bg-primary-soft p-4')}
      >
        <span id={labelId} className="sr-only">
          {copy.fileChooseLabel}
        </span>
        <FileChooser
          id={inputId}
          labelledBy={labelId}
          accept="application/pdf,image/png,image/jpeg,image/webp"
          disabled={busy}
          fileName={file?.name ?? null}
          chooseText={file ? copy.fileChange : copy.fileChoose}
          emptyText={copy.fileNone}
          onChoose={choose}
        />
        {file ? (
          <>
            <TextField
              label={copy.fileNameLabel}
              value={name}
              maxLength={NAME_MAX}
              disabled={busy}
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
            <div>
              <Button type="submit" variant="light" disabled={busy}>
                {busy ? copy.fileUploading : copy.fileUpload}
              </Button>
            </div>
          </>
        ) : null}
      </form>
    </LessonSection>
  );
}
