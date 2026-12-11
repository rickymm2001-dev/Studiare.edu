// Piezas de la página de clase que no cambian entre computadora y teléfono. Las migas, lo que se ve sin acceso (la
// compra de la clase, del bloque o de la materia, o el aviso de otro dispositivo) y la navegación a la clase anterior
// y siguiente. Salieron de LessonScreen sin cambiar lo que hacen
import { Link } from 'react-router';
import { PurchasePanel } from '@/features/purchase/PurchasePanel';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import type { LessonPage } from '../store/lessonView';
import { blockPath, lessonPath, subjectPath } from '../store/paths';

const text = contentLaneText.lesson;

export function LessonCrumbs({ page }: { page: LessonPage }) {
  return (
    <nav aria-label={text.breadcrumbLabel} className="text-sm text-fg-muted">
      <ol className="m-0 flex list-none flex-wrap items-center gap-x-2 p-0">
        <li>
          <Link
            to={subjectPath(page.subjectSlug)}
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {page.subjectTitle}
          </Link>
        </li>
        <li aria-hidden>/</li>
        <li>
          <Link
            to={blockPath(page.subjectSlug, page.blockSlug)}
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {page.blockTitle}
          </Link>
        </li>
      </ol>
    </nav>
  );
}

export function NoAccess({ page }: { page: LessonPage }) {
  const mine = contentLaneText.myCourses;
  if (page.deviceBlocked) {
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
  return (
    <section aria-labelledby="clase-sin-acceso" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="clase-sin-acceso" className="text-lg font-bold text-fg">
          {text.noAccessTitle}
        </h2>
        <p className="text-fg-muted">{text.noAccessBody}</p>
      </div>
      {page.lessonOffer ? (
        <PurchasePanel
          productId={page.lessonOffer.productId}
          title={page.title}
          priceMxn={page.lessonOffer.priceMxn}
        />
      ) : (
        <p className="text-sm text-fg-muted">{text.notForSale}</p>
      )}
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {page.blockOffer ? (
          <li>
            <Link
              to={blockPath(page.subjectSlug, page.blockSlug)}
              className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              {text.buyBlock(page.blockTitle)}
            </Link>
            <span className="text-fg-muted"> {t.billing.price(page.blockOffer.priceMxn)}</span>
          </li>
        ) : null}
        {page.subjectOffer ? (
          <li>
            <Link
              to={subjectPath(page.subjectSlug)}
              className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              {text.buySubject(page.subjectTitle)}
            </Link>
            <span className="text-fg-muted"> {t.billing.price(page.subjectOffer.priceMxn)}</span>
          </li>
        ) : null}
      </ul>
      <Button asChild variant="secondary" className="self-start">
        <Link to={subjectPath(page.subjectSlug)}>
          {contentLaneText.block.backToSubject(page.subjectTitle)}
        </Link>
      </Button>
    </section>
  );
}

export function LessonNav({ page }: { page: LessonPage }) {
  return (
    <nav aria-label={text.navLabel} className="flex flex-wrap items-stretch justify-between gap-3">
      {page.previous ? (
        <Button asChild variant="secondary">
          <Link to={lessonPath(page.previous.id)} rel="prev">
            <span aria-hidden>←</span>
            <span className="flex flex-col items-start text-left">
              <span className="text-xs text-fg-muted">{text.previous}</span>
              <span>{page.previous.title}</span>
            </span>
          </Link>
        </Button>
      ) : (
        <span />
      )}
      {page.next ? (
        <Button asChild variant="secondary">
          <Link to={lessonPath(page.next.id)} rel="next">
            <span className="flex flex-col items-end text-right">
              <span className="text-xs text-fg-muted">{text.next}</span>
              <span>{page.next.title}</span>
            </span>
            <span aria-hidden>→</span>
          </Link>
        </Button>
      ) : (
        <Button asChild variant="secondary">
          <Link to={blockPath(page.subjectSlug, page.blockSlug)}>{text.backToBlock}</Link>
        </Button>
      )}
    </nav>
  );
}
