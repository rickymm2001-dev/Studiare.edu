// Materiales de la clase, PDF e imágenes. Un botón por archivo lo baja con la sesión del alumno (la política del
// bucket vuelve a revisar el acceso) y lo entrega como descarga. Nunca se arma una dirección a mano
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
        <Button variant="secondary" size="sm" onClick={retry}>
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
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {state.value.items.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line p-3"
          >
            {/* Un nombre de archivo largo y sin espacios se parte en vez de salirse de la pantalla del teléfono */}
            <span className="min-w-0 text-sm wrap-anywhere">
              <span className="font-semibold text-fg">{item.title}</span>{' '}
              <span className="text-fg-muted">({text.materialKind[item.kind]})</span>
            </span>
            <Button
              variant="secondary"
              size="sm"
              // En el teléfono mide los 44 px de un dedo
              className="max-lg:min-h-11"
              disabled={busy !== null}
              aria-label={text.download(item.title)}
              onClick={() => void download(item)}
            >
              {busy === item.id ? text.downloading : text.downloadShort}
            </Button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby="materiales-clase" className="flex flex-col gap-2.5">
      <h2 id="materiales-clase" className="text-lg font-bold text-fg">
        {text.materialsTitle}
      </h2>
      {body}
      <p role="alert" aria-live="assertive" className="min-h-5 text-sm text-danger">
        {failure}
      </p>
    </section>
  );
}
