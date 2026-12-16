// Piezas de la página de clase que no cambian entre computadora y teléfono (rediseño de Ricardo del 14 de diciembre
// de 2026, láminas 48 y 52). Las migas de materia y clase, el encabezado con el título, la duración con el
// vencimiento y la píldora de clase anterior y siguiente, y lo que se ve sin acceso. El mensaje centrado, la compra
// de la clase sola, el aviso de otro dispositivo y los dos botones para volver a la materia y al bloque
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { longDate } from '@/features/billing/planState';
import { PurchasePanel } from '@/features/purchase/PurchasePanel';
import { tourScreenOfPath } from '@/features/tour/anchors';
import { t } from '@/i18n/core';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { SignInToBuy } from '../catalog/BuyPanel';
import { useSignedOut } from '../catalog/useSignedOut';
import type { LessonPage } from '../store/lessonView';
import { blockPath, lessonPath, subjectPath } from '../store/paths';

const text = contentLaneText.lesson;
const store = contentLaneText.store;

const CRUMB = 'inline-flex min-h-11 items-center underline underline-offset-4';

/** Materia y clase. La clase es donde estás, y la materia lleva al catálogo con ella elegida */
export function LessonCrumbs({ page }: { page: LessonPage }) {
  return (
    <nav aria-label={text.breadcrumbLabel} className="text-sm text-fg-muted">
      <ol className="m-0 flex list-none flex-wrap items-center gap-x-2.5 p-0">
        <li>
          <Link to={subjectPath(page.subjectSlug)} className={CRUMB}>
            {page.subjectTitle}
          </Link>
        </li>
        <li aria-hidden>/</li>
        <li className="min-w-0">
          <Link to={lessonPath(page.id)} aria-current="page" className={CRUMB}>
            {page.title}
          </Link>
        </li>
      </ol>
    </nav>
  );
}

/** La duración y, con la clase activa, hasta cuándo. En un solo renglón */
function factsOf(page: LessonPage): string {
  const facts: string[] = [];
  if (page.durationSeconds !== null) facts.push(store.duration(page.durationSeconds));
  if (page.canWatch && page.endsAt) facts.push(text.accessUntil(longDate(page.endsAt)));
  return facts.join(' · ');
}

/**
 * El encabezado de la clase. A la izquierda el título con la duración y el vencimiento, y a la derecha la píldora de
 * clase anterior y siguiente, que en el teléfono baja a todo el ancho. El h1 recibe el foco al navegar, como en
 * ScreenHeader, y aquí también se ponen el título de la pestaña y el ancla del recorrido guiado
 */
export function LessonHeader({ page, className }: { page: LessonPage; className?: string }) {
  const facts = factsOf(page);
  const position = page.syllabus.findIndex((entry) => entry.current) + 1;
  const screenKey = tourScreenOfPath(useLocation().pathname);
  return (
    <header
      data-tour-screen={screenKey}
      className={cn(
        'animate-rise flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-6',
        className,
      )}
    >
      <title>{t.app.documentTitle(page.title)}</title>
      <div className="flex min-w-0 flex-col gap-1.5">
        {page.isFreeSample ? (
          <Badge variant="info" className="mb-0.5 self-start">
            {store.sample}
          </Badge>
        ) : null}
        {position > 0 && page.syllabus.length > 1 ? (
          <p className="text-xs font-semibold tracking-wide text-primary-ink uppercase">
            {lessonLaneText.eyebrow(position, page.syllabus.length, page.blockTitle)}
          </p>
        ) : null}
        <h1 tabIndex={-1} className="screen-title outline-none">
          {page.title}
        </h1>
        {facts ? <p className="text-sm leading-tight text-fg-muted">{facts}</p> : null}
        {/* Una clase de muestra se ve sin comprarla, y aquí se dice */}
        {page.canWatch && !page.hasAccess ? (
          <p className="text-sm leading-tight text-fg-muted">{text.sampleNotice}</p>
        ) : null}
      </div>
      <LessonNav page={page} />
    </header>
  );
}

// Con el borde de la píldora la mitad mide los 44 px de un botón
const NAV_HALF =
  'flex min-h-[2.5625rem] min-w-0 flex-1 items-center gap-5 py-1 text-primary-ink transition-colors hover:bg-primary-soft focus-visible:outline-offset-[-3px] lg:flex-none';
const NAV_LABEL = 'text-xs leading-[1.2] font-normal text-fg-muted';
const NAV_TITLE =
  'line-clamp-2 text-base leading-[1.25] font-bold break-words lg:line-clamp-1 lg:max-w-[17.5rem]';

/**
 * Clase anterior y siguiente en una píldora partida en dos. Si falta una, esa mitad no sale y la píldora queda de
 * una pieza. Sin ninguna de las dos no se pinta
 */
export function LessonNav({ page }: { page: LessonPage }) {
  const { previous, next } = page;
  if (!previous && !next) return null;
  return (
    <nav
      aria-label={text.navLabel}
      className="flex w-full min-w-0 overflow-hidden rounded-full border-[1.5px] border-indicator bg-surface lg:w-auto lg:shrink-0"
    >
      {previous ? (
        <Link
          to={lessonPath(previous.id)}
          rel="prev"
          className={cn(
            NAV_HALF,
            'justify-between pr-5 pl-3.5',
            next ? 'border-r-[1.5px] border-indicator' : null,
          )}
        >
          <ArrowLeft aria-hidden className="size-4 shrink-0" />
          <span className="flex min-w-0 flex-col items-end text-right">
            {/* El espacio no se pinta entre renglones, y separa las dos partes del nombre que se lee */}
            <span className={NAV_LABEL}>{text.previous}</span>{' '}
            <span className={NAV_TITLE}>{previous.title}</span>
          </span>
        </Link>
      ) : null}
      {next ? (
        <Link
          to={lessonPath(next.id)}
          rel="next"
          className={cn(NAV_HALF, 'justify-between pr-4 pl-5')}
        >
          <span className="flex min-w-0 flex-col items-start text-left">
            <span className={NAV_LABEL}>{text.next}</span>{' '}
            <span className={NAV_TITLE}>{next.title}</span>
          </span>
          <ArrowRight aria-hidden className="size-4 shrink-0" />
        </Link>
      ) : null}
    </nav>
  );
}

/** El mensaje centrado de una clase que no está en el acceso del alumno (lámina 52) */
export function NoAccessIntro({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col items-center gap-2 text-center', className)}>
      <h2 id="clase-sin-acceso" className="text-lg font-bold text-fg">
        {text.noAccessTitle}
      </h2>
      <p className="text-xl text-fg-muted">{text.noAccessBody}</p>
    </div>
  );
}

/**
 * La compra de la clase sola. Es la compra directa de siempre (PurchasePanel), con las mismas piezas que BuyPanel
 * del catálogo. Sin sesión invita a crear la cuenta o a entrar y regresa a la clase. Una clase sin oferta lo dice
 */
export function LessonPurchase({ page }: { page: LessonPage }) {
  const signedOut = useSignedOut();
  if (!page.lessonOffer) return <p className="text-sm text-fg-muted">{text.notForSale}</p>;
  if (signedOut) {
    return <SignInToBuy returnTo={lessonPath(page.id)} priceMxn={page.lessonOffer.priceMxn} />;
  }
  return (
    <PurchasePanel
      productId={page.lessonOffer.productId}
      title={page.title}
      priceMxn={page.lessonOffer.priceMxn}
    />
  );
}

/** Otro dispositivo es el activo. No se sabe qué tiene el alumno, así que no se le ofrece comprar */
export function DeviceBlocked() {
  const mine = contentLaneText.myCourses;
  return (
    <section aria-labelledby="clase-dispositivo" className="flex flex-col gap-2">
      <h2 id="clase-dispositivo" className="text-lg font-bold text-fg">
        {mine.deviceTitle}
      </h2>
      <p className="text-fg-muted">{mine.deviceBody}</p>
      <Button asChild className="self-start">
        <Link to={accessLaneText.paths.devices}>{mine.devicesLink}</Link>
      </Button>
    </section>
  );
}

const BACK_LINK = 'h-auto w-full py-2 text-center whitespace-normal';

/** Volver a la materia y volver al bloque, a todo el ancho debajo del temario (lámina 52) */
export function LessonBackLinks({ page }: { page: LessonPage }) {
  return (
    <div className="flex flex-col gap-2">
      <Button asChild variant="secondary" className={BACK_LINK}>
        <Link to={subjectPath(page.subjectSlug)}>
          {contentLaneText.block.backToSubject(page.subjectTitle)}
        </Link>
      </Button>
      <Button asChild variant="secondary" className={BACK_LINK}>
        <Link to={blockPath(page.subjectSlug, page.blockSlug)}>{text.backToBlock}</Link>
      </Button>
    </div>
  );
}
