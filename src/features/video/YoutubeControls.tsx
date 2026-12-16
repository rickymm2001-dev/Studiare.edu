// Los controles de Studiare para los videos de respaldo en YouTube (16 de diciembre de 2026, pedido de Ricardo).
// El marco de YouTube va sin su barra y sin recibir el mouse, así que no muestra Mirar en YouTube, ni el título con
// su enlace, ni el menú del clic derecho con la dirección del video. Mientras corre, un escudo transparente tapa
// todo el marco y al tocarlo pausa. Abajo va una barra propia con play, tiempo, avance, velocidad y sonido, que habla
// con el reproductor por el puente de mensajes
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import { formatLessonClock } from '@/engines/lessonMoments';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';

const text = t.lanes.content.video.controls;
const YOUTUBE_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export function YoutubeControls({
  playing,
  started,
  seconds,
  duration,
  onPlay,
  onPause,
  onSeek,
  onRate,
  onMuted,
}: {
  playing: boolean;
  /** Ya arrancó alguna vez. Antes de eso solo se ve el botón grande de play */
  started: boolean;
  seconds: number;
  duration: number;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (seconds: number) => void;
  onRate: (rate: number) => void;
  onMuted: (muted: boolean) => void;
}) {
  const [rate, setRate] = useState(1);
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
            'absolute inset-x-0 bottom-0 z-[6] flex items-center gap-2 bg-linear-to-t from-black/75 to-transparent px-3 pt-6 pb-2 text-white transition-opacity duration-200 sm:gap-3',
            playing &&
              'opacity-0 group-hover/player:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100',
          )}
        >
          <button
            type="button"
            aria-label={playing ? text.pause : text.play}
            onClick={playing ? onPause : onPlay}
            className="flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            {playing ? (
              <Pause aria-hidden className="size-5" />
            ) : (
              <Play aria-hidden className="size-5" />
            )}
          </button>
          <span className="shrink-0 text-xs font-semibold tabular-nums">
            {formatLessonClock(seconds)}
            {total > 0 ? ` / ${formatLessonClock(total)}` : ''}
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
            className="h-1.5 min-w-0 flex-1 cursor-pointer accent-white"
          />
          <select
            aria-label={text.speed}
            value={rate}
            onChange={(event) => {
              const next = Number(event.currentTarget.value);
              setRate(next);
              onRate(next);
            }}
            className="shrink-0 cursor-pointer rounded-md bg-black/40 px-1.5 py-1 text-xs font-semibold text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            {YOUTUBE_RATES.map((option) => (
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
            className="flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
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
