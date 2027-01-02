// Piezas de la página de clase que no cambian entre computadora y teléfono (rediseño de Ricardo, lámina 11 del PPT de
// vistas del 16 de diciembre de 2026). El encabezado con el título, la duración con el vencimiento y, a la derecha,
// las flechas de clase anterior y siguiente con los controles de la clase, y lo que se ve sin acceso. El mensaje centrado,
// la compra de la clase sola, el aviso de otro dispositivo y los dos botones para volver a la materia y al bloque
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router';
import { ViewBarSlotContext } from '@/app/layout/viewBarSlot';
import { isFeatureEnabled } from '@/config/featureFlags';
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
import { LessonCartBuy } from './LessonCartBuy';

const text = contentLaneText.lesson;
const store = contentLaneText.store;

/** Los botones con palabras del encabezado. En el teléfono más angostos, para que quepan en un renglón a 360 px */
export const HEADER_BUTTON = 'min-h-11 max-sm:gap-1 max-sm:px-2.5 max-[22rem]:px-2 [&_svg]:size-4';

const CRUMB = 'inline-flex min-h-11 items-center underline underline-offset-4';

/** Materia y clase, para la clase sin acceso. Con acceso la clase ya no lleva migas (lámina 11) */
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
 * El encabezado de la clase. A la izquierda el título con la duración y el vencimiento, y a la derecha las flechas de
 * clase anterior y siguiente y los controles. En el teléfono bajan a su propio renglón, uno solo. El h1 recibe el foco al
 * navegar, como en ScreenHeader, y aquí también se ponen el título de la pestaña y el ancla del recorrido guiado
 */
export function LessonHeader({
  page,
  unitStep = null,
  tools,
  className,
}: {
  page: LessonPage;
  /** Lo que sigue al terminar la unidad. Si lleva a la misma clase que la flecha, la reemplaza */
  unitStep?: UnitStep | null;
  /** Lo que va después de las flechas de las clases, Marcar como vista y el reloj de Enfoque */
  tools?: ReactNode;
  className?: string;
}) {
  const facts = factsOf(page);
  const position = page.syllabus.findIndex((entry) => entry.current) + 1;
  const screenKey = tourScreenOfPath(useLocation().pathname);
  const signedOut = useSignedOut();
  const bar = useContext(ViewBarSlotContext);
  const heading = (
    <>
      {page.isFreeSample ? (
        <Badge variant="info" className="mb-0.5 self-start">
          {store.sample}
        </Badge>
      ) : null}
      {/* Con acceso el encabezado va limpio (lámina 11). Sin acceso dice en qué clase del curso estás */}
      {!page.canWatch && position > 0 && page.syllabus.length > 1 ? (
        <p className="text-xs font-semibold tracking-wide text-primary-ink uppercase">
          {lessonLaneText.eyebrow(position, page.syllabus.length, page.blockTitle)}
        </p>
      ) : null}
      {/* Un nombre con una palabra más ancha que el teléfono, como uno que viene de un archivo con guiones bajos,
          se parte en vez de salirse de la pantalla */}
      <h1 tabIndex={-1} className="screen-title wrap-anywhere outline-none">
        {page.title}
      </h1>
    </>
  );
  const details = (
    <>
      {facts ? <p className="text-sm leading-tight text-fg-muted">{facts}</p> : null}
      {/* Una clase de muestra se ve sin comprarla, y aquí se dice. Sin sesión dice también que hace falta la cuenta */}
      {page.canWatch && !page.hasAccess ? (
        <p className="text-sm leading-tight text-fg-muted">
          {signedOut ? text.sampleNoticeSignedOut : text.sampleNotice}
        </p>
      ) : null}
    </>
  );
  const controls = (
    <>
      <LessonNav page={page} unitStep={unitStep} />
      {tools}
    </>
  );
  // Con acceso y con la barra de la vista todo va en ella, en un solo renglón, y el video empieza más arriba. Las clases
  // lesson-wide no llegan hasta allá, porque la barra está fuera del espacio de la clase
  if (bar && page.canWatch) {
    return (
      <>
        <title>{t.app.documentTitle(page.title)}</title>
        {bar.node
          ? createPortal(
              <header
                data-tour-screen={screenKey}
                className={cn('animate-rise flex items-center justify-between gap-6', className)}
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  {heading}
                  {details}
                </div>
                <div className="flex shrink-0 items-start gap-2">{controls}</div>
              </header>,
              bar.node,
            )
          : null}
      </>
    );
  }
  // Sin acceso el título va en la barra, y la duración y las flechas se quedan en su renglón
  const Row = bar ? 'div' : 'header';
  return (
    <>
      {bar?.node
        ? createPortal(
            <header data-tour-screen={screenKey} className="animate-rise flex flex-col gap-1">
              {heading}
            </header>,
            bar.node,
          )
        : null}
      <Row
        data-tour-screen={bar ? undefined : screenKey}
        className={cn(
          'animate-rise flex flex-col gap-3 lesson-wide:flex-row lesson-wide:items-center lesson-wide:justify-between lesson-wide:gap-6',
          className,
        )}
      >
        <title>{t.app.documentTitle(page.title)}</title>
        <div className="flex min-w-0 flex-col gap-1.5">
          {bar ? null : heading}
          {details}
        </div>
        <div className="flex min-w-0 flex-wrap items-start gap-2 max-sm:gap-1.5 max-[22rem]:gap-1 lesson-wide:shrink-0">
          {controls}
        </div>
      </Row>
    </>
  );
}

/** Lo que sigue al marcar como vista la última clase de la unidad. La unidad que viene si está abierta, o repasar */
export interface UnitStep {
  label: string;
  /** El nombre completo del enlace, con el de la unidad */
  name: string;
  href: string;
  /** Lo que lleva el enlace a repasar, para empezar de una vez */
  state?: unknown;
  /** Lo que anuncia el lector de pantalla cuando aparece */
  announce: string;
}

/**
 * Clase anterior y siguiente. La anterior es una flecha y la siguiente lleva además sus palabras, porque es la que dice por
 * dónde seguir. El nombre de la clase va en el nombre del enlace y en su ayuda al pasar el ratón, porque a la vista ya está
 * en el temario. Si falta una, la otra queda sola. Sin ninguna de las dos no se pinta
 */
export function LessonNav({
  page,
  unitStep = null,
}: {
  page: LessonPage;
  unitStep?: UnitStep | null;
}) {
  const { previous } = page;
  // Al terminar la unidad el botón de lo que sigue lleva a la misma clase, y dos botones iguales confunden
  const next = page.next && unitStep?.href === lessonPath(page.next.id) ? null : page.next;
  if (!previous && !next) return null;
  // La ayuda es idéntica al nombre. Si difieren en algo, el lector de pantalla lee las dos
  const previousName = previous ? `${text.previous} ${previous.title}` : '';
  const nextName = next ? `${lessonLaneText.nextLesson} ${next.title}` : '';
  return (
    <nav aria-label={text.navLabel} className="flex shrink-0 gap-2 max-sm:gap-1">
      {previous ? (
        <Button asChild variant="light" size="icon">
          <Link
            to={lessonPath(previous.id)}
            rel="prev"
            aria-label={previousName}
            title={previousName}
          >
            <ChevronLeft aria-hidden />
          </Link>
        </Button>
      ) : null}
      {next ? (
        <Button asChild variant="light" size="sm" className={HEADER_BUTTON}>
          <Link to={lessonPath(next.id)} rel="next" aria-label={nextName} title={nextName}>
            {/* En el teléfono va más corto, para que los botones sigan en un solo renglón */}
            <span className="max-sm:hidden">{lessonLaneText.nextLesson}</span>
            <span className="sm:hidden">{lessonLaneText.nextLessonShort}</span>
            <ChevronRight aria-hidden className="max-[22rem]:hidden" />
          </Link>
        </Button>
      ) : null}
    </nav>
  );
}

/** El botón de lo que sigue, lleno porque es la acción del momento. Va después de Vista, así el que se pulsó no se mueve */
export function UnitStepLink({ step }: { step: UnitStep }) {
  return (
    <>
      <Button asChild size="sm" className={HEADER_BUTTON}>
        <Link to={step.href} state={step.state} aria-label={step.name} title={step.name}>
          {step.label}
          <ChevronRight aria-hidden className="max-sm:hidden" />
        </Link>
      </Button>
      <span role="status" className="sr-only">
        {step.announce}
      </span>
    </>
  );
}

/**
 * Lo que va en el lugar del video de una clase de muestra cuando no hay sesión. El servidor no entrega el video sin
 * cuenta, así que en vez de un reproductor que falla se invita a crear la cuenta o a entrar, y se regresa a la clase
 */
export function SampleSignedOut({ page }: { page: LessonPage }) {
  const paths = accessLaneText.paths;
  const copy = text.sampleSignedOut;
  const from = lessonPath(page.id);
  return (
    <section
      aria-labelledby="clase-muestra-sin-sesion"
      className="flex flex-col items-start gap-3 p-2 lg:p-4"
    >
      <h2 id="clase-muestra-sin-sesion" className="text-lg font-bold text-fg">
        {copy.title}
      </h2>
      <p className="max-w-prose text-fg-muted">{copy.body}</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to={paths.signUp} state={{ from }}>
            {copy.signUp}
          </Link>
        </Button>
        <Button asChild variant="secondary">
          <Link to={paths.signIn} state={{ from }}>
            {copy.signIn}
          </Link>
        </Button>
      </div>
    </section>
  );
}

/**
 * Lo que va en el lugar del video de una clase que el alumno sí tiene cuando su sesión se cerró con la clase abierta,
 * por ejemplo desde otro equipo. Dice lo mismo que el reproductor sin sesión, y Entrar regresa a la clase
 */
export function SessionEnded({ page }: { page: LessonPage }) {
  const copy = contentLaneText.video;
  return (
    <section
      aria-labelledby="clase-sesion-terminada"
      className="flex flex-col items-start gap-3 p-2 lg:p-4"
    >
      <h2 id="clase-sesion-terminada" className="text-lg font-bold text-fg">
        {copy.states.unauthorized.title}
      </h2>
      <p className="max-w-prose text-fg-muted">{copy.states.unauthorized.description}</p>
      <Button asChild>
        <Link to={accessLaneText.paths.signIn} state={{ from: lessonPath(page.id) }}>
          {copy.signIn}
        </Link>
      </Button>
    </section>
  );
}

/** Si la unidad o el curso completo de la clase están a la venta. Con eso hay algo que comprar en la ficha del curso */
const courseForSale = (page: LessonPage) => page.blockOffer !== null || page.subjectOffer !== null;

/** Lo que dice el mensaje centrado. Solo promete las formas de compra que esta clase de verdad tiene */
function noAccessBodyOf(page: LessonPage): string {
  const course = courseForSale(page);
  if (page.lessonOffer) return course ? text.noAccessBody : text.noAccessBodyLessonOnly;
  return course ? text.noAccessBodyCourseOnly : text.noAccessBodyNotForSale;
}

/** El mensaje centrado de una clase que no está en el acceso del alumno (lámina 52) */
export function NoAccessIntro({ page, className }: { page: LessonPage; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center gap-2 text-center', className)}>
      <h2 id="clase-sin-acceso" className="text-lg font-bold text-fg">
        {text.noAccessTitle}
      </h2>
      <p className="text-xl text-fg-muted">{noAccessBodyOf(page)}</p>
    </div>
  );
}

/**
 * La compra de la clase sola. Con el carrito prendido se agrega al carrito y se paga ahí, con el cupón y los créditos
 * del alumno (LessonCartBuy), salvo que su unidad o su curso ya estén en el carrito. Con el carrito apagado queda la
 * compra directa de siempre (PurchasePanel). Sin sesión invita a crear la cuenta o a entrar y regresa a la clase, como
 * BuyPanel del catálogo. Una clase sin oferta lo dice
 */
function LessonAlone({ page, cartEnabled }: { page: LessonPage; cartEnabled: boolean }) {
  const signedOut = useSignedOut();
  if (!page.lessonOffer) return <p className="text-sm text-fg-muted">{text.notForSale}</p>;
  if (signedOut) {
    return <SignInToBuy returnTo={lessonPath(page.id)} priceMxn={page.lessonOffer.priceMxn} />;
  }
  if (cartEnabled) {
    return (
      <LessonCartBuy
        productId={page.lessonOffer.productId}
        title={page.title}
        priceMxn={page.lessonOffer.priceMxn}
        unitProductId={page.blockOffer?.productId ?? null}
        courseProductId={page.subjectOffer?.productId ?? null}
      />
    );
  }
  return (
    <PurchasePanel
      productId={page.lessonOffer.productId}
      title={page.title}
      priceMxn={page.lessonOffer.priceMxn}
    />
  );
}

/**
 * Lo que se puede comprar desde una clase con candado. La clase sola, si tiene precio, y el botón que lleva a la
 * ficha del curso, donde están la unidad y el curso completo. Si ni la unidad ni el curso están a la venta el botón no
 * sale, porque en la ficha no habría nada que comprar
 */
export function LessonPurchase({
  page,
  cartEnabled = isFeatureEnabled('courseCart'),
}: {
  page: LessonPage;
  /** Si el carrito está prendido (bandera courseCart). Se inyecta en pruebas */
  cartEnabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <LessonAlone page={page} cartEnabled={cartEnabled} />
      {courseForSale(page) ? (
        <Button asChild variant={page.lessonOffer ? 'secondary' : 'primary'} className="self-start">
          <Link to={blockPath(page.subjectSlug, page.blockSlug)}>{text.seeCourse}</Link>
        </Button>
      ) : null}
    </div>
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
