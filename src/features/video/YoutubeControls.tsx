// Los controles de Studiare para los videos de respaldo en YouTube (16 de diciembre de 2026, pedido de Ricardo).
// El marco de YouTube va sin su barra y sin recibir el mouse, así que no muestra Mirar en YouTube, ni el título con
// su enlace, ni el menú del clic derecho con la dirección del video. Mientras corre, un escudo transparente tapa
// todo el marco y al tocarlo pausa. Abajo va una barra propia con play, saltos de 10 segundos, tiempo, avance,
// velocidad y sonido, que habla con el reproductor por el puente de mensajes. La velocidad la guarda quien la usa
// (LessonPlayer), para recordarla entre clases. En el teléfono la barra de avance va en su propio renglón, arriba de
// los botones, porque junto a ellos no cabe
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { formatLessonClock } from '@/engines/lessonMoments';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { PLAYBACK_RATES } from './playbackRate';
import { SKIP_SECONDS } from './playerKeys';

const text = t.lanes.content.video.controls;
const BUTTON =
  'flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none';

export function YoutubeControls({
  playing,
  started,
  seconds,
  duration,
  rate,
  onPlay,
  onPause,
  onSeek,
  onSkip,
  onRate,
  onMuted,
}: {
  playing: boolean;
  /** Ya arrancó alguna vez. Antes de eso solo se ve el botón grande de play */
  started: boolean;
  seconds: number;
  duration: number;
  /** La velocidad elegida. La recuerda quien usa los controles */
  rate: number;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (seconds: number) => void;
  /** Salta hacia atrás (negativo) o hacia adelante, en segundos */
  onSkip: (delta: number) => void;
  onRate: (rate: number) => void;
  onMuted: (muted: boolean) => void;
}) {
  const [muted, setMuted] = useState(false);
  const total = Math.max(duration, seconds, 0);
  return (
    <>
      {playing ? (
        <button
          type="button"
          data-youtube-shield=""
          aria-label={text.pauseLesson}
          onClick={onPause}
          className="absolute inset-0 z-[4] cursor-pointer focus-visible:outline-none"
        />
      ) : null}
      {started ? (
        <div
          role="group"
          aria-label={text.label}
          className={cn(
            'absolute inset-x-0 bottom-0 z-[6] flex flex-wrap items-center gap-x-2 gap-y-1 bg-black/65 px-3 pt-2 pb-1.5 text-white transition-opacity duration-200 sm:flex-nowrap sm:gap-3 sm:pb-2',
            playing &&
              'opacity-0 group-hover/player:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100',
          )}
        >
          <button
            type="button"
            aria-label={playing ? text.pause : text.play}
            aria-keyshortcuts="K"
            onClick={playing ? onPause : onPlay}
            className={BUTTON}
          >
            {playing ? (
              <Pause aria-hidden className="size-5" />
            ) : (
              <Play aria-hidden className="size-5" />
            )}
          </button>
          <SkipButton
            label={text.back(SKIP_SECONDS)}
            hint={text.backHint(SKIP_SECONDS)}
            shortcuts="ArrowLeft J"
            onClick={() => {
              onSkip(-SKIP_SECONDS);
            }}
          >
            <RotateCcw aria-hidden className="size-6" />
          </SkipButton>
          <SkipButton
            label={text.forward(SKIP_SECONDS)}
            hint={text.forwardHint(SKIP_SECONDS)}
            shortcuts="ArrowRight L"
            onClick={() => {
              onSkip(SKIP_SECONDS);
            }}
          >
            <RotateCw aria-hidden className="size-6" />
          </SkipButton>
          <span className="shrink-0 text-xs font-semibold tabular-nums">
            {formatLessonClock(seconds)}
            {/* En el teléfono solo cabe el tiempo que va. El total sale desde sm */}
            {total > 0 ? (
              <span className="hidden sm:inline">{` / ${formatLessonClock(total)}`}</span>
            ) : null}
          </span>
          <input
            type="range"
            aria-label={text.seek}
            min={0}
            max={Math.max(1, Math.floor(total))}
            step={1}
            value={Math.min(Math.floor(seconds), Math.max(1, Math.floor(total)))}
            aria-valuetext={formatLessonClock(seconds)}
            onChange={(event) => {
              onSeek(Number(event.currentTarget.value));
            }}
            // En el teléfono va primero y a todo lo ancho. Desde sm vuelve a su lugar, entre el tiempo y la velocidad
            className="order-first h-1.5 w-full min-w-0 basis-full cursor-pointer accent-white sm:order-none sm:w-auto sm:flex-1 sm:basis-0"
          />
          <select
            aria-label={text.speed}
            value={rate}
            onChange={(event) => {
              onRate(Number(event.currentTarget.value));
            }}
            // En el teléfono la velocidad y el sonido se van a la derecha del renglón de botones
            className="ml-auto shrink-0 cursor-pointer rounded-md bg-black/40 px-1.5 py-1 text-xs font-semibold text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none sm:ml-0"
          >
            {PLAYBACK_RATES.map((option) => (
              <option key={option} value={option} className="text-black">
                {text.speedOption(option)}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={muted ? text.unmute : text.mute}
            aria-pressed={muted}
            onClick={() => {
              setMuted(!muted);
              onMuted(!muted);
            }}
            className={BUTTON}
          >
            {muted ? (
              <VolumeX aria-hidden className="size-5" />
            ) : (
              <Volume2 aria-hidden className="size-5" />
            )}
          </button>
        </div>
      ) : null}
    </>
  );
}

/** Un salto de unos segundos. El número va dentro de la flecha, para que se lea sin el nombre */
function SkipButton({
  label,
  hint,
  shortcuts,
  onClick,
  children,
}: {
  label: string;
  /** Lo que se ve al dejar el puntero encima, con la tecla */
  hint: string;
  shortcuts: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-keyshortcuts={shortcuts}
      title={hint}
      onClick={onClick}
      className={cn(BUTTON, 'relative')}
    >
      {children}
      <span aria-hidden className="absolute text-[0.5rem] leading-none font-bold tabular-nums">
        {text.skipAmount(SKIP_SECONDS)}
      </span>
    </button>
  );
}
