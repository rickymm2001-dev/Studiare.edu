// Los videos nuevos que todavía no se ven, los que esperan una decisión y los que se pueden regresar al anterior
import { useState } from 'react';
import { readKeptUpload } from '@/data/video/uploadMemory';
import type { VideoStatusResult, VideoSwap } from '@/data/video/videoStatus';
import { Button } from '@/ui/components/button';
import { text } from './instructorState';
import { resumeUntil } from './lesson/lessonVideo';
import type { SwapAction } from './useVideoSwap';

const copy = text.lesson.videoSwap;
const length = text.lesson.videoLength;

function message(swap: VideoSwap, lessonId: string, arrived: readonly number[]): string {
  switch (swap.state) {
    case 'waiting': {
      // Ya llegó completo desde esta página. El servidor tarda un momento en enterarse
      if (arrived.includes(swap.part)) return copy.processing(swap.part, null);
      // Si este navegador recuerda la subida, se puede seguir donde iba
      const kept = readKeptUpload(lessonId, swap.part);
      if (kept?.job !== swap.job) return copy.waiting(swap.part);
      const percent = Math.floor((kept.sent / kept.size) * 100);
      return `${copy.waitingKept(swap.part, percent, kept.name)} ${resumeUntil(kept.expiresAt)}`;
    }
    case 'processing':
      return copy.processing(swap.part, swap.progress);
    case 'review':
      return swap.measuredSeconds === null || swap.expectedSeconds === null
        ? copy.reviewUnknown(swap.part)
        : copy.review(swap.part, length(swap.measuredSeconds), length(swap.expectedSeconds));
    case 'failed':
      return copy.failed(swap.part);
    case 'reverted':
      return copy.reverted(swap.part);
    case 'live':
      return copy.live(swap.part);
  }
}

interface SwapButton {
  action: SwapAction['action'];
  label: string;
}

/** Lo que se puede hacer con la última subida */
function decisionsOf(swap: VideoSwap): SwapButton[] {
  switch (swap.state) {
    case 'review':
      return [
        // Sin duración medida el servidor no lo pone, así que no se ofrece
        ...(swap.measuredSeconds === null
          ? []
          : [{ action: 'confirm' as const, label: copy.confirm(swap.part) }]),
        { action: 'cancel', label: copy.cancel(swap.part) },
      ];
    // Cancelar también mientras se procesa. Si Bunny se atora, es la salida
    case 'waiting':
    case 'processing':
    case 'failed':
      return [{ action: 'cancel', label: copy.cancel(swap.part) }];
    case 'reverted':
      return [{ action: 'confirm', label: copy.again(swap.part) }];
    case 'live':
      return [];
  }
}

/** Regresar depende del video que se ve hoy, no de cómo va la última subida, así que se ofrece en cualquier estado */
const actionsOf = (swap: VideoSwap): SwapButton[] => [
  ...decisionsOf(swap),
  ...(swap.canRestore ? [{ action: 'restore' as const, label: copy.restore(swap.part) }] : []),
  ...(swap.canYoutube ? [{ action: 'youtube' as const, label: copy.youtube(swap.part) }] : []),
];

/** Preguntar otra vez puede traer algo nuevo */
const canChange = (swap: VideoSwap): boolean =>
  swap.state === 'waiting' ||
  swap.state === 'processing' ||
  (swap.state === 'review' && swap.measuredSeconds === null);

/** En lugar de la subida, cuando el servidor no contestó que puede cambiar un video sin cortar la clase */
export function VideoSwapClosed({
  missing,
  run,
}: {
  /** El servidor contestó que todavía no tiene esta parte */
  missing: boolean;
  run: () => Promise<VideoStatusResult>;
}) {
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    await run();
    setBusy(false);
  };
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
      <p role="status" className="m-0 text-sm">
        {missing ? copy.closedMissing : copy.closedUnknown}
      </p>
      <Button
        variant="ghost"
        size="sm"
        className="pointer-coarse:min-h-touch"
        disabled={busy}
        onClick={() => void check()}
      >
        {busy ? copy.checking : copy.check}
      </Button>
    </div>
  );
}

export function VideoSwapList({
  lessonId,
  parts,
  arrived,
  failure,
  uploading,
  run,
}: {
  lessonId: string;
  parts: readonly VideoSwap[];
  /** Los que llegaron completos en esta visita */
  arrived: readonly number[];
  failure: Extract<VideoStatusResult, { ok: false }>['reason'] | null;
  /** El video que esta página está subiendo ahora. Su avance ya se ve en la barra */
  uploading: number | null;
  run: (action?: SwapAction) => Promise<VideoStatusResult>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = parts.filter(
    (swap) =>
      swap.part !== uploading && (swap.state !== 'live' || swap.canRestore || swap.canYoutube),
  );
  const act = async (action?: SwapAction) => {
    setBusy(true);
    setError(null);
    const result = await run(action);
    setBusy(false);
    if (!result.ok && action) setError(copy.actionFailed[result.reason]);
  };
  const failed = failure !== null;
  if (shown.length === 0 && !failed) return null;
  const check =
    failed || shown.some(canChange) ? (
      <Button
        variant="ghost"
        size="sm"
        className="pointer-coarse:min-h-touch"
        disabled={busy}
        onClick={() => void act()}
      >
        {busy ? copy.checking : copy.check}
      </Button>
    ) : null;
  // Con un solo video todo va en el mismo renglón de botones
  const alone = shown.length === 1 && !failed;
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-muted p-3">
      <ul
        aria-label={copy.listLabel}
        aria-live="polite"
        className="m-0 flex list-none flex-col gap-3 p-0"
      >
        {shown.map((swap) => (
          <li key={swap.part} className="flex flex-col items-start gap-2 text-sm">
            <span>{message(swap, lessonId, arrived)}</span>
            <span className="flex max-w-full flex-wrap gap-2 empty:hidden">
              {actionsOf(swap).map(({ action, label }) => (
                <Button
                  key={action}
                  // Poner el nuevo es lo que falta. Lo demás es dejarlo o regresar
                  variant={action === 'confirm' && swap.state === 'review' ? 'primary' : 'light'}
                  size="sm"
                  // El nombre lleva el número del video y puede ser largo. En el teléfono se parte
                  className="max-w-full py-1 whitespace-normal pointer-coarse:min-h-touch"
                  disabled={busy || uploading !== null}
                  onClick={() => void act({ action, part: swap.part, job: swap.job })}
                >
                  {label}
                </Button>
              ))}
              {alone ? check : null}
            </span>
          </li>
        ))}
      </ul>
      {failed && error === null ? <p className="m-0 text-sm">{copy.checkFailed}</p> : null}
      {error !== null ? (
        <p role="alert" className="m-0 text-sm">
          {error}
        </p>
      ) : null}
      {alone || check === null ? null : <div className="-ml-3">{check}</div>}
    </div>
  );
}
