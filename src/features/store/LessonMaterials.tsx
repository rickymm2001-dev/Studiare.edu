// Materiales de la clase, PDF e imágenes. Un botón por archivo lo baja con la sesión del alumno (la política del
// bucket vuelve a revisar el acceso) y lo entrega como descarga. Nunca se arma una dirección a mano
import { Download, FileText, Image as ImageIcon, LoaderCircle } from 'lucide-react';
import { useCallback, useState } from 'react';
import type { LessonMaterial } from '@/data/catalog/lessonMaterials';
import { contentLaneText } from '@/i18n/lanes/content';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import {
  defaultDownloadFile,
  defaultLoadMaterials,
  type DownloadFile,
  type LoadMaterials,
} from './loaders';
import { fileNameFor, saveBlob } from './saveBlob';
import { useLoaded } from './useLoaded';

const text = contentLaneText.lesson;

function downloadMessage(reason: string, title: string): string {
  switch (reason) {
    case 'no_access':
      return text.downloadNoAccess;
    case 'device':
      return text.downloadDevice;
    case 'unauthorized':
      return text.downloadUnauthorized;
    case 'not_configured':
      return text.downloadNotConfigured;
    case 'rate_limited':
      return text.downloadRateLimited;
    default:
      return text.downloadFailed(title);
  }
}

export interface LessonMaterialsProps {
  lessonId: string;
  loadMaterials?: LoadMaterials;
  downloadFile?: DownloadFile;
  /** Cómo se entrega el archivo. Cambia solo en pruebas */
  save?: (blob: Blob, filename: string) => void;
}

export function LessonMaterials({
  lessonId,
  loadMaterials = defaultLoadMaterials,
  downloadFile = defaultDownloadFile,
  save = saveBlob,
}: LessonMaterialsProps) {
  const load = useCallback(() => loadMaterials(lessonId), [loadMaterials, lessonId]);
  const { state, retry } = useLoaded(load);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const download = async (item: LessonMaterial) => {
    if (busy) return;
    setBusy(item.id);
    setFailure(null);
    try {
      const result = await downloadFile(item.id);
      if (!result.ok) {
        setFailure(downloadMessage(result.reason, item.title));
        return;
      }
      save(result.blob, fileNameFor(item.title, item.kind, result.blob.type));
    } catch {
      setFailure(text.downloadFailed(item.title));
    } finally {
      setBusy(null);
    }
  };

  let body;
  if (state.status === 'loading') {
    body = <LoadingState label={text.materialsLoading} />;
  } else if (state.status === 'error' || (!state.value.ok && state.value.reason === 'failed')) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-2">
        <p className="text-sm text-danger">{text.materialsError}</p>
        <Button
          variant="secondary"
          size="sm"
          className="pointer-coarse:min-h-touch"
          onClick={retry}
        >
          {text.materialsRetry}
        </Button>
      </div>
    );
  } else if (!state.value.ok) {
    body = <p className="text-sm text-fg-muted">{text.materialsNoAccess}</p>;
  } else if (state.value.items.length === 0) {
    body = <p className="text-sm text-fg-muted">{text.materialsEmpty}</p>;
  } else {
    body = (
      <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
        {state.value.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary-ink [&_svg]:size-5"
            >
              {item.kind === 'image' ? (
                <ImageIcon strokeWidth={1.75} />
              ) : (
                <FileText strokeWidth={1.75} />
              )}
            </span>
            {/* Un nombre de archivo largo y sin espacios se parte en vez de salirse de la pantalla del teléfono */}
            <span className="min-w-0 flex-1 text-sm wrap-anywhere">
              <span className="font-semibold text-fg">{item.title}</span>{' '}
              <span className="text-fg-muted">({text.materialKind[item.kind]})</span>
            </span>
            <Button
              variant="light"
              // Redondo, de los 44 px de un dedo
              size="icon"
              disabled={busy !== null}
              aria-busy={busy === item.id}
              aria-label={text.download(item.title)}
              title={busy === item.id ? text.downloading : text.downloadShort}
              onClick={() => void download(item)}
            >
              {busy === item.id ? (
                <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
              ) : (
                <Download aria-hidden />
              )}
            </Button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section
      aria-labelledby="materiales-clase"
      className="rounded-lg border border-line bg-surface p-4"
    >
      <h2 id="materiales-clase" className="mb-2.5 text-base font-bold text-heading">
        {text.materialsTitle}
      </h2>
      {body}
      <p role="alert" aria-live="assertive" className="mt-2 text-sm text-danger empty:mt-0">
        {failure}
      </p>
    </section>
  );
}
