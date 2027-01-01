// La sesión semanal en vivo, para Inicio y Mis cursos. Resalta en pastel plano, claro en claro y apagado en oscuro. Dice qué
// día es la próxima, a qué hora, de qué curso y con quién, y lleva a Google Meet y a Google Calendar. Si el curso no tiene
// sesión no pinta nada. El enlace llega solo a quien ya lo tiene (data/catalog/courseSupport.ts)
import { CalendarPlus, Video } from 'lucide-react';
import { useId } from 'react';
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import { googleCalendarLink, nextSlotLocal } from '@/engines/courseSupport';
import { supportLaneText } from '@/i18n/lanes/support';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';

const text = supportLaneText.mine.live;

/** ene, feb. Solo adorna la fecha, que va completa junto al horario */
const shortMonth = (month: number): string =>
  new Date(2000, month - 1, 1).toLocaleDateString('es-MX', { month: 'short' }).replace('.', '');

export function LiveSessionCard({
  support,
  now,
  as: Heading = 'h2',
  className,
}: {
  support: MySubjectSupport;
  /** La hora de hoy, para saber cuál es la próxima */
  now: Date;
  /** El nivel del título, según dónde vaya la tarjeta */
  as?: 'h2' | 'h3' | 'h4';
  className?: string;
}) {
  const titleId = useId();
  // El grupo de estudio puede tener su propia hora y su propio enlace
  const url = support.group?.liveUrl ?? support.liveUrl;
  const slot = support.group?.liveSlot ?? support.liveSlot;
  // La sesión es de quien ya tiene el porcentaje del curso que pide
  if (support.tier !== 'group' || (!url && !support.hasLive)) return null;
  const next = slot ? nextSlotLocal(slot, now)?.dateLabel : undefined;
  const calendar =
    slot && url
      ? googleCalendarLink(slot, now, {
          title: text.eventTitle(support.subjectTitle),
          details: `${text.eventDetails(support.subjectTitle, support.group?.name ?? null)}\n${url}`,
          location: url,
        })
      : null;
  return (
    <Card tone="soft" aria-labelledby={titleId} className={className}>
      <div className="flex items-start gap-4">
        <div
          aria-hidden
          className="grid size-14 shrink-0 place-items-center content-center rounded-lg bg-surface text-heading"
        >
          {next ? (
            <>
              <span className="text-xl leading-none font-extrabold tabular-nums">{next.day}</span>
              <span className="text-xs font-semibold">{shortMonth(next.month)}</span>
            </>
          ) : (
            <Video className="size-6" />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <Heading id={titleId} className="m-0 text-xl font-bold text-heading">
            {text.title}
          </Heading>
          {slot ? (
            <p className="m-0 text-base font-semibold">
              {supportLaneText.slot(slot.weekday, slot.time)}
            </p>
          ) : null}
          {next ? (
            <p className="m-0 text-sm text-fg-muted">
              {text.next(supportLaneText.nextDate(next.day, next.month))}
            </p>
          ) : null}
          <p className="m-0 text-sm text-fg-muted">
            {support.subjectTitle} · {support.instructorName}
          </p>
        </div>
      </div>
      {url ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild size="sm" className="min-h-touch sm:min-h-9">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={text.joinLabel(support.subjectTitle)}
            >
              <Video aria-hidden />
              {text.join}
            </a>
          </Button>
          {calendar ? (
            <Button asChild size="sm" variant="light" className="min-h-touch sm:min-h-9">
              <a
                href={calendar}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={text.calendarLabel(support.subjectTitle)}
              >
                <CalendarPlus aria-hidden />
                {text.calendar}
              </a>
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="m-0 mt-3 text-sm text-fg-muted">{text.pending}</p>
      )}
    </Card>
  );
}
