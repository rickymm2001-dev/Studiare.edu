// En qué va el primer video de una clase, mientras no está listo. Todavía no hay otro que se vea, así que no se dice que la clase
// esté vacía ni se ofrece dejar o cambiar uno que no existe. Cuando la clase ya tiene un video, de eso se encarga VideoSwapList
import { useState } from 'react';
import { readKeptUpload } from '@/data/video/uploadMemory';
import type { VideoStatusResult, VideoSwap } from '@/data/video/videoStatus';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { keepFocus } from '../course/courseActions';
import { text } from '../instructorState';
import type { SwapAction } from '../useVideoSwap';
import { resumeUntil } from './lessonVideo';

const copy = text.lesson.firstVideo;
const shared = text.lesson.videoSwap;

interface Row {
  part: number;
  /** null es que llegó completo en esta visita y el servidor todavía no dice en qué va */
  swap: VideoSwap | null;
  /** El archivo ya está completo en el servidor. Quitarlo obliga a subirlo desde el principio */
  whole: boolean;
}

function messageOf({ swap, whole }: Row, lessonId: string): string {
  if (swap === null) return copy.processing(null);
  switch (swap.state) {
    case 'waiting': {
      if (whole) return copy.processing(null);
      // Si este navegador recuerda la subida, se puede seguir donde iba
      const kept = readKeptUpload(lessonId, swap.part);
      if (kept?.job !== swap.job) return copy.waiting;
      const percent = Math.floor((kept.sent / kept.size) * 100);
      return `${copy.waitingKept(percent, kept.name)} ${resumeUntil(kept.expiresAt)}`;
    }
    case 'review':
      return swap.measuredSeconds === null
        ? copy.reviewUnknown
        : copy.review(text.lesson.videoLength(swap.measuredSeconds));
    case 'failed':
      return copy.failed;
    case 'processing':
      return copy.processing(swap.progress);
    // Ya se puso y la clase se está leyendo otra vez
    case 'live':
    case 'reverted':
      return copy.processing(null);
  }
}

/** Preguntar otra vez puede traer algo nuevo */
const canChange = ({ swap }: Row): boolean =>
  swap === null ||
  swap.state === 'waiting' ||
  swap.state === 'processing' ||
  (swap.state === 'review' && swap.measuredSeconds === null);

export function FirstVideoStatus({
  id,
  lessonId,
  unheard,
  parts,
  swaps,
  arrived,
  failure,
  run,
  next,
}: {
  /** Para llevarle el foco cuando se va lo que lo tenía */
  id: string;
  lessonId: string;
  /** Se sabe que hay uno en camino, y el servidor todavía no contesta en qué va o no se le pudo preguntar */
  unheard: boolean;
  /** Los que van en camino, sin el que esta página está subiendo. Su avance ya se ve en la barra */
  parts: readonly number[];
  swaps: readonly VideoSwap[];
  /** Los que llegaron completos en esta visita */
  arrived: readonly number[];
  failure: Extract<VideoStatusResult, { ok: false }>['reason'] | null;
  run: (action?: SwapAction) => Promise<VideoStatusResult>;
  /** A dónde pasa el foco si el botón que lo tenía se fue */
  next: () => HTMLElement | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // El que se pidió quitar, mientras se confirma
  const [removing, setRemoving] = useState<VideoSwap | null>(null);
  const rows = parts.map((part): Row => {
    const swap = swaps.find((one) => one.part === part) ?? null;
    const whole =
      arrived.includes(part) || swap?.state === 'processing' || swap?.state === 'review';
    return { part, swap, whole };
  });
  const act = async (action?: SwapAction) => {
    const before = document.activeElement;
    setBusy(true);
    setError(null);
    const result = await run(action);
    setBusy(false);
    if (!result.ok && action) setError(shared.actionFailed[result.reason]);
    keepFocus(before, next);
  };
  const failed = failure !== null;
  if (rows.length === 0 && !failed && !unheard) return null;
  const check =
    failed || rows.some(canChange) ? (
      <Button
        variant="ghost"
        size="sm"
        className="pointer-coarse:min-h-touch"
        disabled={busy}
        onClick={() => void act()}
      >
        {busy ? shared.checking : shared.check}
      </Button>
    ) : null;
  // Con un solo video que ya tiene sus botones, revisar va en el mismo renglón
  const alone =
    rows.length === 1 && !failed && rows[0]?.swap != null && rows[0].swap.state !== 'live';
  return (
    <div
      id={id}
      tabIndex={-1}
      role="group"
      aria-label={copy.listLabel}
      className="flex flex-col gap-3 rounded-lg bg-muted p-3 outline-offset-2"
    >
      <ul aria-live="polite" className="m-0 flex list-none flex-col gap-3 p-0 empty:hidden">
        {rows.length === 0 && unheard ? <li className="text-sm">{copy.onWay(!failed)}</li> : null}
        {rows.map((row) => {
          const { part, swap } = row;
          const said = messageOf(row, lessonId);
          const many = rows.length > 1;
          const named = (label: string) =>
            many ? { 'aria-label': copy.actionFor(label, part) } : {};
          const look = {
            variant: 'light',
            size: 'sm',
            className: 'pointer-coarse:min-h-touch',
            disabled: busy,
          } as const;
          return (
            <li key={part} className="flex flex-col items-start gap-2 text-sm">
              <span>{many ? copy.numbered(part, said) : said}</span>
              {swap === null || swap.state === 'live' ? null : (
                <span className="flex max-w-full flex-wrap gap-2">
                  {/* Sin duración medida el servidor no lo pone, así que no se ofrece */}
                  {swap.state === 'review' && swap.measuredSeconds !== null ? (
                    <Button
                      {...look}
                      variant="primary"
                      {...named(copy.confirm)}
                      onClick={() => void act({ action: 'confirm', part, job: swap.job })}
                    >
                      {copy.confirm}
                    </Button>
                  ) : null}
                  <Button
                    {...look}
                    {...named(row.whole ? copy.remove : copy.drop)}
                    onClick={() => {
                      if (row.whole) setRemoving(swap);
                      else void act({ action: 'cancel', part, job: swap.job });
                    }}
                  >
                    {row.whole ? copy.remove : copy.drop}
                  </Button>
                  {alone ? check : null}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {failed && error === null ? (
        <p className="m-0 text-sm">
          {failure === 'unavailable' ? copy.checkMissing : copy.checkFailed}
        </p>
      ) : null}
      {error !== null ? (
        <p role="alert" className="m-0 text-sm">
          {error}
        </p>
      ) : null}
      {alone || check === null ? null : <div className="-ml-3">{check}</div>}
      <ConfirmDialog
        open={removing !== null}
        danger
        title={copy.remove}
        body={copy.removeBody}
        confirmLabel={copy.removeConfirm}
        cancelLabel={text.cancel}
        onCancel={() => {
          setRemoving(null);
        }}
        onConfirm={() => {
          if (!removing) return;
          const { part, job } = removing;
          setRemoving(null);
          void act({ action: 'cancel', part, job });
        }}
      />
    </div>
  );
}
